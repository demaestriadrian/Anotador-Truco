import { env, exports } from 'cloudflare:workers'
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { describe, expect, it, vi } from 'vitest'
import { PROTOCOL_VERSION, type ClientMessage, type CreatedRoom, type ServerMessage } from '@/core/ports/protocol'
import type { Role } from '@/core/domain/permissions'
import type { RoomCommand } from '@/core/ports/types'
import type { Env } from '../src/env'

const ORIGIN = 'https://anotador-truco.pages.dev'
type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>

const salas = (env as unknown as Env).ROOMS
const worker = (path: string, init?: RequestInit) =>
    (exports as unknown as { default: Fetcher }).default.fetch(`https://salas.test${path}`, init)

const crear = async (scoreA = 0, limit = 30): Promise<CreatedRoom> => {
    const res = await worker('/rooms', {
        method: 'POST',
        // IP propia por sala: el límite de creación no tiene que interferir entre tests.
        headers: { Origin: ORIGIN, 'CF-Connecting-IP': crypto.randomUUID() },
        body: JSON.stringify({
            teams: { team_a: { name: 'Uno', score: scoreA }, team_b: { name: 'Dos', score: 2 } },
            limit,
        }),
    })
    expect(res.status).toBe(201)
    return res.json()
}

// Cliente mínimo: guarda lo recibido y permite esperar el próximo mensaje de un tipo.
const conectar = async (roomId: string, token?: string, version = PROTOCOL_VERSION) => {
    const res = await worker(`/rooms/${roomId}/ws`, { headers: { Origin: ORIGIN, Upgrade: 'websocket' } })
    const ws = res.webSocket!
    const recibidos: ServerMessage[] = []
    ws.addEventListener('message', (e) => { recibidos.push(JSON.parse(e.data as string)) })
    ws.accept()

    const enviar = (m: ClientMessage) => ws.send(JSON.stringify(m))
    const esperar = <T extends ServerMessage['type']>(type: T) =>
        vi.waitFor(() => {
            const i = recibidos.findIndex(m => m.type === type)
            if (i < 0) throw new Error(`No llegó ${type}: ${JSON.stringify(recibidos)}`)
            return recibidos.splice(i, 1)[0] as Of<T>
        })
    const comando = (cmd: RoomCommand, cmdId = 'c1') => enviar({ type: 'COMMAND', cmdId, cmd })

    if (token) enviar({ type: 'HELLO', token, version })
    return { ws, recibidos, enviar, esperar, comando }
}

const sumar = (teamId: 'team_a' | 'team_b') => ({ type: 'ADD_POINTS', teamId, amount: 1 }) as const

// Sala con un cliente conectado por cada permiso.
const salaCompleta = async (scoreA = 0, limit = 30) => {
    const { roomId, token } = await crear(scoreA, limit)
    const full = await conectar(roomId, token)
    const { tokens } = await full.esperar('WELCOME')
    const entrar = async (role: Role) => {
        const c = await conectar(roomId, tokens[role])
        await c.esperar('WELCOME')
        return c
    }
    return {
        roomId, tokens, full,
        team_a: await entrar('team_a'), team_b: await entrar('team_b'), view: await entrar('view'),
    }
}

describe('entrada', () => {
    it('rechaza orígenes ajenos', async () => {
        expect((await worker('/rooms', { method: 'POST', headers: { Origin: 'https://otro.com' } })).status).toBe(403)
        expect((await worker('/rooms', { method: 'POST', headers: { Origin: 'http://localhost:5500' } })).status).toBe(403)
        expect((await worker('/rooms/abcdefghijkl/ws', { headers: { Upgrade: 'websocket' } })).status).toBe(403)
    })

    it('rechaza una partida inválida', async () => {
        const res = await worker('/rooms', { method: 'POST', headers: { Origin: ORIGIN }, body: '{"limit":99}' })
        expect(res.status).toBe(400)
    })

    it('arranca con la partida del creador', async () => {
        const { roomId, token } = await crear(7)
        const { role, state } = await (await conectar(roomId, token)).esperar('WELCOME')
        expect(role).toBe('full')
        expect(state.teams.team_a).toEqual({ name: 'Uno', score: 7 })
    })

    it('explica por qué no deja entrar', async () => {
        const { roomId, token } = await crear()
        expect((await (await conectar(roomId, 'inventado')).esperar('ERROR')).code).toBe('token')
        expect((await (await conectar(roomId, token, 999)).esperar('ERROR')).code).toBe('version')
        expect((await (await conectar('abcdefghijkl', token)).esperar('ERROR')).code).toBe('not-found')
    })

    it('no acepta comandos de quien no se presentó', async () => {
        const { roomId } = await crear()
        const intruso = await conectar(roomId)
        intruso.comando(sumar('team_a'))
        expect((await intruso.esperar('ERROR')).code).toBe('token')
    })
})

describe('partida', () => {
    it('difunde cada punto a todos', async () => {
        const sala = await salaCompleta()
        sala.team_a.comando(sumar('team_a'), 'mio')
        for (const c of [sala.full, sala.team_a, sala.team_b, sala.view]) {
            const { cmdId, state } = await c.esperar('APPLIED')
            expect(cmdId).toBe('mio')
            expect(state.teams.team_a.score).toBe(1)
        }
    })

    it.each([
        ['team_a', sumar('team_b')],
        ['team_a', { type: 'RESET' }],
        ['team_b', { type: 'SET_LIMIT', limit: 15 }],
        ['view', sumar('team_a')],
    ] as [('team_a' | 'team_b' | 'view'), RoomCommand][])('%s no puede %o', async (role, cmd) => {
        const sala = await salaCompleta(3)
        sala[role].comando(cmd)
        const { state } = await sala[role].esperar('REJECTED')
        expect(state.teams.team_a.score).toBe(3)
        expect(state.teams.team_b.score).toBe(2)
        expect(state.limit).toBe(30)
        expect(sala.full.recibidos).toEqual([])
    })

    it('un punto con la partida terminada no cambia nada ni molesta al resto', async () => {
        const sala = await salaCompleta(30)
        sala.team_b.comando(sumar('team_b'))
        expect((await sala.team_b.esperar('REJECTED')).state.teams.team_b.score).toBe(2)
        expect(sala.full.recibidos).toEqual([])
    })

    it('sigue donde estaba después de hibernar', async () => {
        const sala = await salaCompleta(5)
        sala.full.comando(sumar('team_a'))
        await sala.view.esperar('APPLIED')

        await evictDurableObject(salas.getByName(sala.roomId))

        sala.team_a.comando(sumar('team_a'))
        expect((await sala.view.esperar('APPLIED')).state.teams.team_a.score).toBe(7)
        sala.view.comando(sumar('team_a'))
        await sala.view.esperar('REJECTED')
    })
})

describe('nueva partida', () => {
    it('lleva a cada uno a la misma sala con su permiso y links nuevos', async () => {
        const sala = await salaCompleta(15, 15)
        // Dos toques simultáneos: tiene que ser una sola sala.
        sala.team_b.enviar({ type: 'NEW_MATCH' })
        sala.full.enviar({ type: 'NEW_MATCH' })

        const salas = new Set<string>()
        for (const role of ['full', 'team_a', 'team_b', 'view'] as const) {
            const { roomId, token } = await sala[role].esperar('MOVED')
            salas.add(roomId)
            expect(token).not.toBe(sala.tokens[role])
            const bienvenida = await (await conectar(roomId, token)).esperar('WELCOME')
            expect(bienvenida.role).toBe(role)
            expect(bienvenida.state).toMatchObject({
                teams: { team_a: { name: 'Uno', score: 0 }, team_b: { name: 'Dos', score: 0 } },
                limit: 15,
                history: [],
            })
        }
        expect(salas.size).toBe(1)
        expect(salas.has(sala.roomId)).toBe(false)

        // Quien llega tarde con el link viejo también va a parar ahí.
        const tarde = await (await conectar(sala.roomId, sala.tokens.view)).esperar('MOVED')
        expect(salas.has(tarde.roomId)).toBe(true)
    })

    it('no se puede pedir sin ganador ni desde un link de solo ver', async () => {
        const enJuego = await salaCompleta(3)
        enJuego.full.enviar({ type: 'NEW_MATCH' })
        enJuego.full.comando(sumar('team_a'))
        await enJuego.full.esperar('APPLIED')

        const terminada = await salaCompleta(30)
        terminada.view.enviar({ type: 'NEW_MATCH' })
        terminada.view.comando(sumar('team_a'))
        await terminada.view.esperar('REJECTED')
        expect(terminada.full.recibidos).toEqual([])
    })
})

describe('links', () => {
    it('cada permiso recibe solo los links que puede compartir', async () => {
        const { roomId, tokens } = await salaCompleta()
        expect(Object.keys(tokens)).toEqual(['full', 'team_a', 'team_b', 'view'])
        const team = await (await conectar(roomId, tokens.team_a)).esperar('WELCOME')
        expect(team.tokens).toEqual({ team_a: tokens.team_a })
    })

    it('regenerar un link echa solo a quienes lo usaban', async () => {
        const sala = await salaCompleta()
        sala.full.enviar({ type: 'ROTATE_LINK', role: 'view' })

        const { tokens } = await sala.full.esperar('TOKENS')
        expect(tokens.view).not.toBe(sala.tokens.view)
        expect(tokens.team_a).toBe(sala.tokens.team_a)
        expect((await sala.view.esperar('ERROR')).code).toBe('token')
        expect((await (await conectar(sala.roomId, sala.tokens.view)).esperar('ERROR')).code).toBe('token')

        sala.team_a.comando(sumar('team_a'))
        await sala.team_a.esperar('APPLIED')
    })

    it('solo quien maneja la partida puede regenerarlos', async () => {
        const sala = await salaCompleta()
        sala.team_a.enviar({ type: 'ROTATE_LINK', role: 'full' })
        sala.team_a.comando(sumar('team_a'))
        await sala.team_a.esperar('APPLIED')
        await (await conectar(sala.roomId, sala.tokens.full)).esperar('WELCOME')
    })
})

describe('vencimiento', () => {
    it('conserva la sala con actividad reciente y borra la abandonada', async () => {
        const { roomId, token } = await crear()
        const stub = salas.getByName(roomId)
        expect(await runDurableObjectAlarm(stub)).toBe(true)
        await (await conectar(roomId, token)).esperar('WELCOME')

        await runInDurableObject(stub, (_room, ctx) => {
            const match = ctx.storage.kv.get<{ updatedAt: number }>('match')!
            ctx.storage.kv.put('match', { ...match, updatedAt: 0 })
        })
        expect(await runDurableObjectAlarm(stub)).toBe(true)
        expect((await (await conectar(roomId, token)).esperar('ERROR')).code).toBe('not-found')
    })
})
