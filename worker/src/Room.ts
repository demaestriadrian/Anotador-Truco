import { DurableObject } from 'cloudflare:workers'
import { GameEngine } from '@/core/application/GameEngine'
import { parseClientMessage } from '@/core/application/validation'
import { canExecute, canManage, canStartNewMatch, ROLES, shareableRoles, type Role } from '@/core/domain/permissions'
import type { PersistedMatchState } from '@/core/ports/persistence'
import { PING, PONG, PROTOCOL_VERSION } from '@/core/ports/protocol'
import type { RoomErrorCode, RoomTokens, ServerMessage } from '@/core/ports/protocol'
import type { RoomCommand } from '@/core/ports/types'
import type { Env } from './env'
import { newRoomId, newToken, newTokens, type Tokens } from './ids'

// Una sala sin movimientos se borra sola pasado este tiempo.
const ROOM_TTL = 7 * 24 * 60 * 60 * 1000
// Ningún mensaje legítimo se acerca a esto.
const MAX_MESSAGE = 2048

interface StoredMatch { state: PersistedMatchState; updatedAt: number }
interface NextRoom { roomId: string; tokens: Tokens }
// Viaja con el socket: sobrevive a la hibernación, cuando la memoria del objeto se pierde.
interface Attachment { role: Role }

const send = (ws: WebSocket, message: ServerMessage) => {
    try {
        ws.send(JSON.stringify(message))
    } catch {
        // Se estaba cerrando: al reconectar recibe el estado completo.
    }
}

const reject = (ws: WebSocket, code: RoomErrorCode) => {
    send(ws, { type: 'ERROR', code })
    // Se le saca el permiso ya mismo: el cierre puede demorar y hasta entonces seguiría en la lista.
    ws.serializeAttachment(null)
    ws.close(1008, code)
}

const roleOf = (ws: WebSocket): Role | undefined =>
    (ws.deserializeAttachment() as Attachment | null)?.role

/**
 * Una partida compartida. Corre el MISMO `GameEngine` que la app, como autoridad: cada comando se
 * valida, se chequea contra el permiso del link, se aplica, se guarda y se difunde.
 */
export class Room extends DurableObject<Env> {
    private engine?: GameEngine

    constructor(ctx: DurableObjectState, env: Env) {
        super(ctx, env)
        // Contesta el latido sin despertar a la sala.
        ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG))
    }

    /** Crea la sala. Idempotente: repetirlo no pisa una partida en curso. */
    async create(state: PersistedMatchState, tokens: Tokens): Promise<void> {
        if (this.tokens) return
        this.ctx.storage.kv.put('tokens', tokens)
        this.save(state)
        await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL)
    }

    async fetch(): Promise<Response> {
        const { 0: client, 1: server } = new WebSocketPair()
        this.ctx.acceptWebSocket(server)
        return new Response(null, { status: 101, webSocket: client })
    }

    async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
        const message = typeof data === 'string' && data.length <= MAX_MESSAGE ? parseClientMessage(data) : null
        if (!message) return reject(ws, 'bad-message')
        if (message.type === 'HELLO') return this.hello(ws, message.token, message.version)

        const role = roleOf(ws)
        if (!role) return reject(ws, 'token')
        // La partida siguió en otra sala: acá ya no se anota.
        if (this.next) return this.moveToNext([ws])

        switch (message.type) {
            case 'COMMAND': return this.execute(ws, role, message.cmdId, message.cmd)
            case 'ROTATE_LINK': return this.rotate(ws, role, message.role)
            case 'NEW_MATCH': return this.startNewMatch(role)
        }
    }

    async alarm(): Promise<void> {
        const updatedAt = this.ctx.storage.kv.get<StoredMatch>('match')?.updatedAt ?? 0
        const expiresAt = updatedAt + ROOM_TTL
        if (Date.now() < expiresAt) {
            await this.ctx.storage.setAlarm(expiresAt)
            return
        }
        this.ctx.getWebSockets().forEach(ws => reject(ws, 'not-found'))
        this.engine = undefined
        await this.ctx.storage.deleteAll()
    }

    // ─── Mensajes ───

    private async hello(ws: WebSocket, token: string, version: number): Promise<void> {
        if (version !== PROTOCOL_VERSION) return reject(ws, 'version')
        const tokens = this.tokens
        if (!tokens) return reject(ws, 'not-found')
        const role = ROLES.find(r => tokens[r] === token)
        if (!role) return reject(ws, 'token')

        ws.serializeAttachment({ role } satisfies Attachment)
        if (this.next) return this.moveToNext([ws])
        send(ws, {
            type: 'WELCOME',
            role,
            state: this.getEngine().getPersistedState(),
            tokens: this.tokensFor(role),
        })
    }

    private execute(ws: WebSocket, role: Role, cmdId: string, cmd: RoomCommand): void {
        const engine = this.getEngine()
        const before = JSON.stringify(engine.getPersistedState())
        if (canExecute(role, cmd)) engine.dispatch(cmd)

        const state = engine.getPersistedState()
        if (JSON.stringify(state) === before) return send(ws, { type: 'REJECTED', cmdId, state })
        for (const socket of this.members()) send(socket, { type: 'APPLIED', cmdId, cmd, state })
    }

    private rotate(ws: WebSocket, role: Role, target: Role): void {
        if (!canManage(role)) return
        this.ctx.storage.kv.put('tokens', { ...this.tokens!, [target]: newToken() })

        for (const socket of this.members()) {
            const socketRole = roleOf(socket)!
            if (socketRole === target && socket !== ws) reject(socket, 'token')
            else if (canManage(socketRole)) send(socket, { type: 'TOKENS', tokens: this.tokensFor(socketRole) })
        }
    }

    private async startNewMatch(role: Role): Promise<void> {
        if (!canStartNewMatch(role, this.getEngine().getState().finished)) return
        // Se guarda ANTES de crearla: si dos personas tocan a la vez, o algo falla en el medio,
        // siempre es la misma sala.
        this.ctx.storage.kv.put<NextRoom>('next', { roomId: newRoomId(), tokens: newTokens() })
        await this.moveToNext(this.members())
    }

    // Lleva a cada uno a la sala siguiente con el MISMO permiso que tenía en esta.
    private async moveToNext(sockets: WebSocket[]): Promise<void> {
        const { roomId, tokens } = this.next!
        const { teams, limit } = this.getEngine().getPersistedState()
        await this.env.ROOMS.getByName(roomId).create({
            teams: {
                team_a: { name: teams.team_a.name, score: 0 },
                team_b: { name: teams.team_b.name, score: 0 },
            },
            limit,
        }, tokens)

        for (const socket of sockets) {
            const role = roleOf(socket)
            if (!role) continue
            send(socket, { type: 'MOVED', roomId, token: tokens[role] })
            socket.close(1000, 'moved')
        }
    }

    // ─── Estado ───

    private get tokens() { return this.ctx.storage.kv.get<Tokens>('tokens') }
    private get next() { return this.ctx.storage.kv.get<NextRoom>('next') }

    private tokensFor(role: Role): RoomTokens {
        const tokens = this.tokens!
        return Object.fromEntries(shareableRoles(role).map(r => [r, tokens[r]]))
    }

    // Sockets que ya se presentaron con un token válido.
    private members(): WebSocket[] {
        return this.ctx.getWebSockets().filter(ws => roleOf(ws) !== undefined)
    }

    private save(state: PersistedMatchState): void {
        this.ctx.storage.kv.put<StoredMatch>('match', { state, updatedAt: Date.now() })
    }

    // El engine vive en memoria y se rehace desde el storage al despertar de la hibernación.
    private getEngine(): GameEngine {
        this.engine ??= new GameEngine({
            persistence: {
                load: () => this.ctx.storage.kv.get<StoredMatch>('match')?.state ?? null,
                save: (state) => this.save(state),
            },
        })
        return this.engine
    }
}
