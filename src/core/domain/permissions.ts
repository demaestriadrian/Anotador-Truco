// Permisos de una partida compartida. Funciones puras que usan los dos lados: el servidor para
// HACERLOS CUMPLIR y la UI para no ofrecer lo que no se puede hacer.
import type { TeamId } from '@/core/domain/constants'
import type { RoomCommand } from '@/core/ports/types'

// Qué puede hacer quien entra con un link: anotar en los dos equipos, en uno solo, o solo ver.
export const ROLES = ['full', 'team_a', 'team_b', 'view'] as const
export type Role = typeof ROLES[number]

// Anotar en un equipo incluye cambiarle el nombre.
export const canScore = (role: Role, teamId: TeamId): boolean => role === 'full' || role === teamId

// Lo que afecta a toda la partida: límite, reinicio y administrar los links.
export const canManage = (role: Role): boolean => role === 'full'

// "Nueva Partida" la puede pedir cualquiera que anote, pero solo con la actual ya definida.
export const canStartNewMatch = (role: Role, finished: boolean): boolean => finished && role !== 'view'

export const canExecute = (role: Role, cmd: RoomCommand): boolean => {
    switch (cmd.type) {
        case 'ADD_POINTS':
        case 'REMOVE_POINTS':
        case 'SET_TEAM_NAME':
            return canScore(role, cmd.teamId)
        case 'SET_LIMIT':
        case 'RESET':
            return canManage(role)
    }
}

// Links que cada permiso puede compartir: nadie puede repartir más permiso del que tiene.
export const shareableRoles = (role: Role): readonly Role[] => role === 'full' ? ROLES : [role]
