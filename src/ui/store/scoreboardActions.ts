import { sumarPunto, restarPunto, gameState } from '@/infrastructure/adapters/solidGameController'
import { puedeAnotar } from '@/infrastructure/adapters/roomController'
import { playSound } from '@/ui/audio/soundPlayer'
import type { Zone } from '@/ui/store/presentationStore'
import type { TeamId } from '@/core/domain/constants'

export const zoneToTeam = (zone: Zone): TeamId => zone === 'A' ? 'team_a' : 'team_b'

// Los gestos solo despachan el comando: los fósforos los acomoda `createBoardSync` a partir del
// puntaje, y la animación la dispara el efecto reactivo de `createMatchstickLogic`.

// En una partida compartida se puede anotar en un solo equipo, o en ninguno. Un fósforo del depósito
// sirve para cualquiera de los que se pueda.
export const puedeMover = (from: Zone | 'storage'): boolean =>
    from === 'storage' ? puedeAnotar('team_a') || puedeAnotar('team_b') : puedeAnotar(zoneToTeam(from))

/** +1 al equipo de la zona. */
export const addPointToZone = (zone: Zone) => {
    if (!puedeAnotar(zoneToTeam(zone))) return
    // Si ya estaba terminada, el core bloquea el punto y solo re-emite el aviso de victoria.
    const yaTerminada = gameState.finished
    sumarPunto(zoneToTeam(zone))
    // Si este punto ganó, el evento MATCH_VICTORY ya disparó 'winner' (dispatch síncrono).
    if (!yaTerminada && !gameState.finished) playSound('add')
}

/** −1 al equipo de la zona. */
export const removePointFromZone = (zone: Zone) => {
    if (!puedeAnotar(zoneToTeam(zone))) return
    restarPunto(zoneToTeam(zone))
    playSound('remove')
}
