// Partida compartida vista desde un dispositivo.
//
// Es una réplica OPTIMISTA: el comando se aplica al instante en un engine propio (el arrastre de
// fósforos necesita respuesta inmediata) y se manda al servidor, que es la autoridad. Con cada
// respuesta se parte del estado del servidor y se reaplica lo que sigue sin confirmar.
import { GameEngine } from '@/core/application/GameEngine'
import { canExecute, canStartNewMatch, type Role } from '@/core/domain/permissions'
import type { PersistedMatchState } from '@/core/ports/persistence'
import { PING, PONG, PROTOCOL_VERSION } from '@/core/ports/protocol'
import type { ClientMessage, RoomErrorCode, RoomTokens, ServerMessage } from '@/core/ports/protocol'
import type { GameSession } from '@/core/ports/session'
import type { Command, GameEventListener, GameStateListener, RoomCommand } from '@/core/ports/types'

export interface RoomLink { roomId: string; token: string }

export interface RemoteSessionHandlers {
    onOnline(role: Role, tokens: RoomTokens): void
    onOffline(): void
    onTokens(tokens: RoomTokens): void
    onMoved(link: RoomLink): void                 // la partida siguió en otra sala
    onFatal(code: RoomErrorCode): void            // reintentar no sirve
    onRemoteCommand(cmd: RoomCommand): void       // lo anotó otro dispositivo
}

const RETRY_BASE = 500
const RETRY_MAX = 15_000
const WELCOME_TIMEOUT = 10_000
const PING_INTERVAL = 25_000
const PONG_TIMEOUT = 8_000

type Timer = ReturnType<typeof setTimeout> | undefined

export class RemoteGameSession implements GameSession {
    private readonly engine = new GameEngine()
    private ws?: WebSocket
    private role?: Role                // definido solo mientras hay conexión
    private pending: { cmdId: string; cmd: RoomCommand }[] = []
    private nextCmdId = 0
    // Distingue los comandos propios de los de otro dispositivo, que numera igual.
    private readonly clientId = Math.random().toString(36).slice(2)
    private attempts = 0
    private retryTimer: Timer
    private watchdog: Timer            // espera de WELCOME o de PONG: si vence, la conexión está muerta
    private pingTimer: ReturnType<typeof setInterval> | undefined
    private closed = false

    constructor(
        private readonly link: RoomLink,
        private readonly serverUrl: string,
        private readonly handlers: RemoteSessionHandlers,
        lastKnown?: PersistedMatchState,
    ) {
        // Hasta que responda el servidor se muestra lo último que se supo de la partida.
        if (lastKnown) this.engine.sync(lastKnown)
    }

    start(): void {
        window.addEventListener('online', this.wake)
        document.addEventListener('visibilitychange', this.wake)
        this.connect()
    }

    stop(): void {
        this.closed = true
        window.removeEventListener('online', this.wake)
        document.removeEventListener('visibilitychange', this.wake)
        clearTimeout(this.retryTimer)
        this.dropSocket()
    }

    // ─── GameSession ───

    getState() { return this.engine.getState() }
    getPersistedState() { return this.engine.getPersistedState() }
    subscribe(fn: GameStateListener) { return this.engine.subscribe(fn) }
    subscribeEvents(fn: GameEventListener) { return this.engine.subscribeEvents(fn) }

    // Sin conexión o sin permiso no hace nada: en una sala nunca se anota "para después".
    dispatch(cmd: Command): void {
        if (!this.role) return
        // En una sala la partida no se finaliza en el lugar: se pasa a una nueva.
        if (cmd.type === 'FINALIZE_MATCH') {
            if (canStartNewMatch(this.role, this.engine.getState().finished)) this.send({ type: 'NEW_MATCH' })
            return
        }
        if (!canExecute(this.role, cmd)) return

        const cmdId = `${this.clientId}-${this.nextCmdId++}`
        this.pending.push({ cmdId, cmd })
        this.send({ type: 'COMMAND', cmdId, cmd })
        this.engine.dispatch(cmd)
    }

    rotateLink(role: Role): void {
        this.send({ type: 'ROTATE_LINK', role })
    }

    // ─── Mensajes ───

    private receive(message: ServerMessage): void {
        switch (message.type) {
            case 'WELCOME':
                clearTimeout(this.watchdog)
                this.attempts = 0
                this.role = message.role
                this.pingTimer = setInterval(() => this.ping(), PING_INTERVAL)
                this.handlers.onOnline(message.role, message.tokens)
                this.engine.sync(message.state)
                break
            case 'APPLIED': {
                const mine = this.confirm(message.cmdId)
                this.rebase(message.state, mine ? undefined : message.cmd)
                if (!mine) this.handlers.onRemoteCommand(message.cmd)
                break
            }
            case 'REJECTED':
                this.confirm(message.cmdId)
                this.rebase(message.state)
                break
            case 'TOKENS':
                this.handlers.onTokens(message.tokens)
                break
            case 'MOVED':
                this.stop()
                this.handlers.onMoved({ roomId: message.roomId, token: message.token })
                break
            case 'ERROR':
                this.stop()
                this.handlers.onFatal(message.code)
                break
        }
    }

    // Saca de pendientes un comando propio. Devuelve false si era de otro dispositivo.
    private confirm(cmdId: string): boolean {
        const before = this.pending.length
        this.pending = this.pending.filter(p => p.cmdId !== cmdId)
        return this.pending.length < before
    }

    private rebase(state: PersistedMatchState, remoteCmd?: RoomCommand): void {
        const scratch = new GameEngine()
        scratch.sync(state)
        this.pending.forEach(({ cmd }) => scratch.dispatch(cmd))
        this.engine.sync(scratch.getPersistedState(), remoteCmd)
    }

    // ─── Conexión ───

    private connect(): void {
        clearTimeout(this.retryTimer)
        this.dropSocket()

        const ws = new WebSocket(`${this.serverUrl.replace(/^http/, 'ws')}/rooms/${this.link.roomId}/ws`)
        this.ws = ws
        ws.onopen = () => this.send({ type: 'HELLO', token: this.link.token, version: PROTOCOL_VERSION })
        ws.onmessage = ({ data }) => {
            if (data === PONG) clearTimeout(this.watchdog)
            else this.receive(JSON.parse(data as string) as ServerMessage)
        }
        ws.onclose = () => this.lost()
        this.watchdog = setTimeout(() => this.lost(), WELCOME_TIMEOUT)
    }

    private lost(): void {
        this.dropSocket()
        if (this.closed) return
        this.handlers.onOffline()
        const delay = Math.min(RETRY_MAX, RETRY_BASE * 2 ** this.attempts++)
        // Con algo de azar, para que no vuelvan todos juntos si se cayó el servidor.
        this.retryTimer = setTimeout(() => this.connect(), delay * (0.75 + Math.random() / 2))
    }

    private dropSocket(): void {
        clearTimeout(this.watchdog)
        clearInterval(this.pingTimer)
        this.role = undefined
        // No se sabe si lo pendiente llegó: se descarta, y al volver manda el estado del servidor.
        // Reenviarlo podría anotar dos veces el mismo punto.
        this.pending = []
        if (!this.ws) return
        this.ws.onopen = this.ws.onmessage = this.ws.onclose = null
        this.ws.close()
        this.ws = undefined
    }

    // Volvió la red o la app al frente: no esperar al próximo reintento ni al próximo latido.
    private wake = (): void => {
        if (document.visibilityState === 'hidden') return
        if (this.role) this.ping()
        else if (this.ws?.readyState !== WebSocket.CONNECTING) this.connect()
    }

    private ping(): void {
        if (this.ws?.readyState !== WebSocket.OPEN) return
        this.ws.send(PING)
        clearTimeout(this.watchdog)
        this.watchdog = setTimeout(() => this.lost(), PONG_TIMEOUT)
    }

    private send(message: ClientMessage): void {
        if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message))
    }
}
