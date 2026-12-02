import { createEffect, onCleanup, untrack } from 'solid-js'
import { gameState, onStateChange } from '@/infrastructure/adapters/solidGameController'
import { presentationState, reconcileZone, type Zone } from '@/ui/store/presentationStore'
import type { TeamId } from '@/core/domain/constants'

const ZONES: readonly { zone: Zone; teamId: TeamId }[] = [
    { zone: 'A', teamId: 'team_a' },
    { zone: 'B', teamId: 'team_b' },
]

/**
 * Deriva la mesa del puntaje: ante cada cambio de estado reacomoda los fósforos del equipo cuyo
 * score cambió. Es el ÚNICO lugar que pone o saca fósforos, venga el punto de donde venga.
 *
 * Arranca cuando `matchstickSize` deja de ser null (recién ahí se puede posicionar) colocando al
 * instante los de la partida restaurada.
 */
export const createBoardSync = () => {
    const shown: Record<TeamId, number> = { team_a: 0, team_b: 0 }
    let started = false

    const sync = (animate: boolean) => {
        const changed = ZONES
            .map(({ zone, teamId }) => ({ zone, teamId, prev: shown[teamId], next: gameState.teams[teamId].score }))
            .filter(({ prev, next }) => prev !== next)
            // Primero el que baja: devuelve fósforos al depósito antes de que el otro los necesite.
            .sort((x, y) => (x.next - x.prev) - (y.next - y.prev))

        for (const { zone, teamId, prev, next } of changed) {
            shown[teamId] = next
            reconcileZone(zone, prev, next, animate)
        }
    }

    createEffect(() => {
        if (started || !presentationState.matchstickSize) return
        started = true
        untrack(() => sync(false))
    })

    onCleanup(onStateChange(() => {
        if (started) sync(true)
    }))
}
