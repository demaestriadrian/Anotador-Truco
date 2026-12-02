// Validación de datos que vienen de AFUERA (storage, red): nada de esto se puede asumir bien formado.
import { LIMITES_VALIDOS, MAX_NOMBRE, type Limit, type TeamId } from '@/core/domain/constants'
import { ROLES, type Role } from '@/core/domain/permissions'
import type { ScoreHistoryEntry } from '@/core/domain/history'
import type { PersistedMatchState } from '@/core/ports/persistence'
import type { ClientMessage } from '@/core/ports/protocol'
import type { RoomCommand } from '@/core/ports/types'

const TEAM_IDS: readonly TeamId[] = ['team_a', 'team_b']

type Raw = Record<string, unknown>
const isObject = (raw: unknown): raw is Raw => typeof raw === 'object' && raw !== null
const isTeamId = (raw: unknown): raw is TeamId => TEAM_IDS.includes(raw as TeamId)
const isLimit = (raw: unknown): raw is Limit => LIMITES_VALIDOS.includes(raw as Limit)

// Un dato roto no invalida toda la partida: las entradas inválidas se descartan una a una.
const sanitizeHistory = (raw: unknown): ScoreHistoryEntry[] => {
    if (!Array.isArray(raw)) return []
    return raw
        .filter((e) =>
            isObject(e) && isTeamId(e.teamId) &&
            Number.isFinite(e.delta) && Number.isFinite(e.scoreAfter) && Number.isFinite(e.timestamp))
        .map(({ teamId, delta, scoreAfter, timestamp }) => ({ teamId, delta, scoreAfter, timestamp }))
}

/** Partida saneada (solo los campos conocidos), o null si no tiene la forma esperada. */
export const parseMatchState = (raw: unknown): PersistedMatchState | null => {
    if (!isObject(raw) || !isLimit(raw.limit) || !isObject(raw.teams)) return null

    const teams = {} as PersistedMatchState['teams']
    for (const id of TEAM_IDS) {
        const team = raw.teams[id]
        if (!isObject(team) || typeof team.name !== 'string') return null
        if (typeof team.score !== 'number' || !Number.isFinite(team.score) || team.score < 0) return null
        teams[id] = { name: team.name.slice(0, MAX_NOMBRE), score: team.score }
    }
    // `history` es opcional: las partidas guardadas antes del historial no lo tienen.
    return { teams, limit: raw.limit, history: sanitizeHistory(raw.history) }
}

const parseRoomCommand = (raw: unknown): RoomCommand | null => {
    if (!isObject(raw)) return null
    switch (raw.type) {
        case 'ADD_POINTS':
        case 'REMOVE_POINTS':
            // La app anota siempre de a un punto: cualquier otra cantidad no salió de ella.
            return isTeamId(raw.teamId) && raw.amount === 1
                ? { type: raw.type, teamId: raw.teamId, amount: 1 }
                : null
        case 'SET_TEAM_NAME': {
            if (!isTeamId(raw.teamId) || typeof raw.name !== 'string') return null
            const name = raw.name.trim()
            return name && name.length <= MAX_NOMBRE
                ? { type: 'SET_TEAM_NAME', teamId: raw.teamId, name }
                : null
        }
        case 'SET_LIMIT':
            return isLimit(raw.limit) ? { type: 'SET_LIMIT', limit: raw.limit } : null
        case 'RESET':
            return { type: 'RESET' }
        default:
            return null
    }
}

/** Mensaje de un cliente, o null si no respeta el protocolo. */
export const parseClientMessage = (text: string): ClientMessage | null => {
    let raw: unknown
    try {
        raw = JSON.parse(text)
    } catch {
        return null
    }
    if (!isObject(raw)) return null

    switch (raw.type) {
        case 'HELLO':
            return typeof raw.token === 'string' && typeof raw.version === 'number'
                ? { type: 'HELLO', token: raw.token, version: raw.version }
                : null
        case 'COMMAND': {
            const cmd = parseRoomCommand(raw.cmd)
            return cmd && typeof raw.cmdId === 'string' && raw.cmdId.length <= 64
                ? { type: 'COMMAND', cmdId: raw.cmdId, cmd }
                : null
        }
        case 'NEW_MATCH':
            return { type: 'NEW_MATCH' }
        case 'ROTATE_LINK':
            return ROLES.includes(raw.role as Role) ? { type: 'ROTATE_LINK', role: raw.role as Role } : null
        default:
            return null
    }
}
