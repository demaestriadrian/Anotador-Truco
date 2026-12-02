import { describe, expect, it } from 'vitest'
import { canExecute, canStartNewMatch, shareableRoles, type Role } from '@/core/domain/permissions'
import { parseClientMessage, parseMatchState } from '@/core/application/validation'
import type { RoomCommand } from '@/core/ports/types'

const comandos: [string, RoomCommand, Role[]][] = [
    ['sumar en A', { type: 'ADD_POINTS', teamId: 'team_a', amount: 1 }, ['full', 'team_a']],
    ['restar en B', { type: 'REMOVE_POINTS', teamId: 'team_b', amount: 1 }, ['full', 'team_b']],
    ['nombrar a A', { type: 'SET_TEAM_NAME', teamId: 'team_a', name: 'X' }, ['full', 'team_a']],
    ['cambiar el límite', { type: 'SET_LIMIT', limit: 15 }, ['full']],
    ['reiniciar', { type: 'RESET' }, ['full']],
]

describe('permisos', () => {
    it.each(comandos)('%s', (_nombre, cmd, permitidos) => {
        const roles: Role[] = ['full', 'team_a', 'team_b', 'view']
        expect(roles.filter(role => canExecute(role, cmd))).toEqual(permitidos)
    })

    it('la partida nueva solo se pide con ganador y anotando', () => {
        expect(canStartNewMatch('team_a', true)).toBe(true)
        expect(canStartNewMatch('full', false)).toBe(false)
        expect(canStartNewMatch('view', true)).toBe(false)
    })

    it('nadie comparte más permiso del que tiene', () => {
        expect(shareableRoles('team_b')).toEqual(['team_b'])
        expect(shareableRoles('view')).toEqual(['view'])
    })
})

describe('validación de mensajes', () => {
    const comando = (cmd: unknown) => parseClientMessage(JSON.stringify({ type: 'COMMAND', cmdId: '1', cmd }))

    it('acepta un comando válido', () => {
        expect(comando({ type: 'ADD_POINTS', teamId: 'team_a', amount: 1 })).not.toBeNull()
    })

    it.each([
        ['más de un punto', { type: 'ADD_POINTS', teamId: 'team_a', amount: 30 }],
        ['puntos negativos', { type: 'REMOVE_POINTS', teamId: 'team_a', amount: -1 }],
        ['equipo inexistente', { type: 'ADD_POINTS', teamId: 'team_c', amount: 1 }],
        ['nombre vacío', { type: 'SET_TEAM_NAME', teamId: 'team_a', name: '  ' }],
        ['nombre largo', { type: 'SET_TEAM_NAME', teamId: 'team_a', name: 'x'.repeat(16) }],
        ['límite inválido', { type: 'SET_LIMIT', limit: 20 }],
        ['finalizar en el lugar', { type: 'FINALIZE_MATCH' }],
        ['nada', null],
    ])('rechaza %s', (_nombre, cmd) => {
        expect(comando(cmd)).toBeNull()
    })

    it('rechaza lo que no es JSON', () => {
        expect(parseClientMessage('{')).toBeNull()
        expect(parseClientMessage('null')).toBeNull()
    })

    it('sanea el historial sin descartar la partida', () => {
        const entrada = { teamId: 'team_a', delta: 1, scoreAfter: 1, timestamp: 5 }
        const state = parseMatchState({
            teams: { team_a: { name: 'A', score: 1 }, team_b: { name: 'B', score: 0 } },
            limit: 30,
            history: [entrada, { teamId: 'x' }, null],
        })
        expect(state?.history).toEqual([entrada])
    })
})
