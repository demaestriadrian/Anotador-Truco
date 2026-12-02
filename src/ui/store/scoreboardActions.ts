import { sumarPunto, restarPunto, gameState } from '@/infrastructure/adapters/solidGameController'
import { playSound } from '@/ui/audio/soundPlayer'
import type { Zone } from '@/ui/store/presentationStore'
import type { TeamId } from '@/core/domain/constants'

export const zoneToTeam = (zone: Zone): TeamId => zone === 'A' ? 'team_a' : 'team_b'

// Los gestos solo despachan el comando: los fósforos los acomoda `createBoardSync` a partir del
// puntaje, y la animación la dispara el efecto reactivo de `createMatchstickLogic`.

/** +1 al equipo de la zona. */
export const addPointToZone = (zone: Zone) => {
    // Si ya estaba terminada, el core bloquea el punto y solo re-emite el aviso de victoria.
    const yaTerminada = gameState.finished
    sumarPunto(zoneToTeam(zone))
    // Si este punto ganó, el evento MATCH_VICTORY ya disparó 'winner' (dispatch síncrono).
    if (!yaTerminada && !gameState.finished) playSound('add')
}

/** −1 al equipo de la zona. */
export const removePointFromZone = (zone: Zone) => {
    restarPunto(zoneToTeam(zone))
    playSound('remove')
}
