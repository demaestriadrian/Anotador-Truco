import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RemoteGameSession } from '@/infrastructure/adapters/remoteGameSession'
import type { PersistedMatchState } from '@/core/ports/persistence'
import type { ClientMessage, ServerMessage } from '@/core/ports/protocol'
import type { GameEvent } from '@/core/ports/types'
import type { Role } from '@/core/domain/permissions'

// Servidor simulado: cada conexión queda registrada y el test decide qué contesta y cuándo.
class FakeSocket {
    static readonly CONNECTING = 0
    static readonly OPEN = 1
    static all: FakeSocket[] = []
    static get last() { return FakeSocket.all[FakeSocket.all.length - 1] }

    readyState = FakeSocket.CONNECTING
    sent: string[] = []
    onopen: (() => void) | null = null
    onmessage: ((e: { data: string }) => void) | null = null
    onclose: (() => void) | null = null

    constructor(readonly url: string) { FakeSocket.all.push(this) }
    send(data: string) { this.sent.push(data) }
    close() { this.readyState = 3 }

    open() { this.readyState = FakeSocket.OPEN; this.onopen?.() }
    reply(message: ServerMessage) { this.onmessage?.({ data: JSON.stringify(message) }) }
    get messages() { return this.sent.map(m => JSON.parse(m) as ClientMessage) }
    get commands() { return this.messages.filter(m => m.type === 'COMMAND') }
}

const estado = (a: number, b: number): PersistedMatchState => ({
    teams: { team_a: { name: 'Uno', score: a }, team_b: { name: 'Dos', score: b } },
    limit: 30,
    history: [],
})
const sumar = (teamId: 'team_a' | 'team_b') => ({ type: 'ADD_POINTS', teamId, amount: 1 }) as const

let session: RemoteGameSession
const handlers = {
    onOnline: vi.fn(), onOffline: vi.fn(), onTokens: vi.fn(),
    onMoved: vi.fn(), onFatal: vi.fn(), onRemoteCommand: vi.fn(),
}
const puntaje = () => {
    const { teams } = session.getState()
    return [teams.team_a.score, teams.team_b.score]
}
const conectar = (role: Role = 'full', state = estado(5, 5)) => {
    FakeSocket.last.open()
    FakeSocket.last.reply({ type: 'WELCOME', role, state, tokens: {} })
}

beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    FakeSocket.all = []
    vi.stubGlobal('WebSocket', FakeSocket)
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }))
    session = new RemoteGameSession({ roomId: 'sala', token: 'secreto' }, 'https://salas.test', handlers, estado(3, 3))
    session.start()
})

afterEach(() => {
    session.stop()
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

describe('RemoteGameSession', () => {
    it('muestra lo último conocido hasta que contesta el servidor, sin dejar anotar', () => {
        session.dispatch(sumar('team_a'))
        expect(puntaje()).toEqual([3, 3])
        conectar()
        expect(puntaje()).toEqual([5, 5])
        expect(FakeSocket.last.commands).toEqual([])
    })

    it('el token no viaja en la URL', () => {
        conectar()
        expect(FakeSocket.last.url).toBe('wss://salas.test/rooms/sala/ws')
        expect(FakeSocket.last.messages[0]).toMatchObject({ type: 'HELLO', token: 'secreto' })
    })

    it('anota al instante y manda el comando una sola vez', () => {
        conectar()
        session.dispatch(sumar('team_a'))
        expect(puntaje()).toEqual([6, 5])
        expect(FakeSocket.last.commands).toHaveLength(1)

        const { cmdId } = FakeSocket.last.commands[0]
        FakeSocket.last.reply({ type: 'APPLIED', cmdId, cmd: sumar('team_a'), state: estado(6, 5) })
        expect(puntaje()).toEqual([6, 5])
        expect(handlers.onRemoteCommand).not.toHaveBeenCalled()
    })

    it('un punto ajeno no pisa el propio que sigue sin confirmar', () => {
        conectar()
        session.dispatch(sumar('team_a'))
        FakeSocket.last.reply({ type: 'APPLIED', cmdId: 'otro-0', cmd: sumar('team_b'), state: estado(5, 6) })
        expect(puntaje()).toEqual([6, 6])
        expect(handlers.onRemoteCommand).toHaveBeenCalledWith(sumar('team_b'))
    })

    it('si el servidor lo rechaza, vuelve atrás', () => {
        conectar()
        session.dispatch(sumar('team_a'))
        FakeSocket.last.reply({ type: 'REJECTED', cmdId: FakeSocket.last.commands[0].cmdId, state: estado(5, 5) })
        expect(puntaje()).toEqual([5, 5])
    })

    it('al reconectar vale el estado del servidor y no se reenvía lo pendiente', () => {
        conectar()
        session.dispatch(sumar('team_a'))
        FakeSocket.last.onclose?.()
        expect(handlers.onOffline).toHaveBeenCalled()
        session.dispatch(sumar('team_b'))

        vi.advanceTimersByTime(1000)
        expect(FakeSocket.all).toHaveLength(2)
        conectar('full', estado(6, 5))
        expect(puntaje()).toEqual([6, 5])
        expect(FakeSocket.last.commands).toEqual([])
    })

    it('detecta una conexión muerta que nunca avisó el cierre', () => {
        conectar()
        vi.advanceTimersByTime(25_000 + 8_000)
        expect(handlers.onOffline).toHaveBeenCalled()
    })

    it('respeta el permiso del link', () => {
        conectar('team_a')
        session.dispatch(sumar('team_b'))
        session.dispatch({ type: 'RESET' })
        expect(puntaje()).toEqual([5, 5])
        expect(FakeSocket.last.commands).toEqual([])
    })

    it('la victoria anotada en otro dispositivo también se anuncia', () => {
        const eventos: GameEvent[] = []
        session.subscribeEvents(e => eventos.push(e))
        conectar('view', estado(29, 5))
        FakeSocket.last.reply({ type: 'APPLIED', cmdId: 'otro-0', cmd: sumar('team_a'), state: estado(30, 5) })
        expect(eventos).toEqual([{ type: 'MATCH_VICTORY', teamId: 'team_a' }])
    })

    it('"Nueva Partida" pide otra sala en vez de borrar esta', () => {
        conectar('team_b', estado(30, 5))
        session.dispatch({ type: 'FINALIZE_MATCH' })
        expect(puntaje()).toEqual([30, 5])
        expect(FakeSocket.last.messages).toContainEqual({ type: 'NEW_MATCH' })

        FakeSocket.last.reply({ type: 'MOVED', roomId: 'otra', token: 'nuevo' })
        expect(handlers.onMoved).toHaveBeenCalledWith({ roomId: 'otra', token: 'nuevo' })
        vi.advanceTimersByTime(60_000)
        expect(FakeSocket.all).toHaveLength(1)
    })

    it('un link revocado no se reintenta', () => {
        FakeSocket.last.open()
        FakeSocket.last.reply({ type: 'ERROR', code: 'token' })
        expect(handlers.onFatal).toHaveBeenCalledWith('token')
        vi.advanceTimersByTime(60_000)
        expect(FakeSocket.all).toHaveLength(1)
    })
})
