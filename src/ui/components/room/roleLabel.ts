import { gameState } from '@/infrastructure/adapters/solidGameController'
import type { Role } from '@/core/domain/permissions'

// Nombre visible de cada permiso, con los nombres que los equipos tienen en ESTA partida.
export const roleLabel = (role: Role): string => {
    switch (role) {
        case 'full': return 'Anota en los dos'
        case 'view': return 'Solo ve'
        default: return `Anota en ${gameState.teams[role].name}`
    }
}
