import { describe, expect, it } from 'vitest'
import { GameEngine } from '@/core/application/GameEngine'
import type { PersistedMatchState } from '@/core/ports/persistence'
import type { GameEvent } from '@/core/ports/types'
import type { Limit, TeamId } from '@/core/domain/constants'

const crear = (scoreA = 0, scoreB = 0, limit: Limit = 30) => {
    let guardado: PersistedMatchState | null = {
        teams: { team_a: { name: 'Uno', score: scoreA }, team_b: { name: 'Dos', score: scoreB } },
        limit,
    }
    const eventos: GameEvent[] = []
    const engine = new GameEngine({
        persistence: { load: () => guardado, save: (s) => { guardado = s } },
        clock: () => 1000,
    })
    engine.subscribeEvents((e) => eventos.push(e))
    return { engine, eventos, guardado: () => guardado }
}
const sumar = (teamId: TeamId) => ({ type: 'ADD_POINTS', teamId, amount: 1 }) as const
const restar = (teamId: TeamId) => ({ type: 'REMOVE_POINTS', teamId, amount: 1 }) as const

describe('GameEngine', () => {
    it('restaura la partida guardada y persiste cada comando', () => {
        const { engine, guardado } = crear(3, 4)
        engine.dispatch(sumar('team_a'))
        expect(engine.getState().teams.team_a.score).toBe(4)
        expect(guardado()?.teams.team_a.score).toBe(4)
    })

    it('no baja de 0 ni deja entrada en el historial por un intento sin efecto', () => {
        const { engine } = crear(0, 0)
        const estado = engine.dispatch(restar('team_a'))
        expect(estado.teams.team_a.score).toBe(0)
        expect(estado.history).toEqual([])
    })

    it.each([15, 30] as const)('anuncia la victoria al llegar a %i', (limit) => {
        const { engine, eventos } = crear(limit - 1, 0, limit)
        const estado = engine.dispatch(sumar('team_a'))
        expect(estado.winner).toBe('team_a')
        expect(eventos).toEqual([{ type: 'MATCH_VICTORY', teamId: 'team_a' }])
    })

    it('bloquea el puntaje con la partida terminada pero vuelve a anunciar', () => {
        const { engine, eventos } = crear(30, 10)
        const estado = engine.dispatch(sumar('team_b'))
        expect(estado.teams.team_b.score).toBe(10)
        expect(eventos).toEqual([{ type: 'MATCH_VICTORY', teamId: 'team_a' }])
    })

    it('deshacer el punto ganador retoma la partida', () => {
        const { engine, eventos } = crear(30, 10)
        expect(engine.dispatch(restar('team_a')).winner).toBeNull()
        expect(eventos).toEqual([{ type: 'MATCH_VICTORY_UNDONE', teamId: 'team_a' }])
    })

    it('finalizar deja 0-0, sin historial y con los mismos nombres', () => {
        const { engine, eventos } = crear(30, 10)
        const estado = engine.dispatch({ type: 'FINALIZE_MATCH' })
        expect(estado.teams.team_a).toMatchObject({ name: 'Uno', score: 0 })
        expect(estado.teams.team_b.score).toBe(0)
        expect(estado.history).toEqual([])
        expect(eventos).toEqual([{ type: 'MATCH_FINALIZED', winnerId: 'team_a' }])
    })
})
