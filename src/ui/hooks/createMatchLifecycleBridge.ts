import { createEffect, onMount, onCleanup } from 'solid-js'
import { gameState, onGameEvent } from '@/infrastructure/adapters/solidGameController'
import { onRemoteCommand } from '@/infrastructure/adapters/roomController'
import { showVictory, hideVictory } from '@/ui/store/victoryStore'
import { playSound } from '@/ui/audio/soundPlayer'
import { MATCH_FINALIZED_LISTENERS } from '@/ui/lifecycle/matchFinalizedListeners'

/**
 * Puente Core → UI del CICLO DE VIDA de la partida (los fósforos los acomoda
 * `createBoardSync`). La UI solo REACCIONA a los eventos del core:
 * - MATCH_VICTORY        → muestra el modal de ganador.
 * - MATCH_VICTORY_UNDONE → lo cierra (se deshizo el punto).
 * - MATCH_FINALIZED      → dispara el pipeline de listeners independientes (cerrar el modal, etc.).
 */
export const createMatchLifecycleBridge = () => {
    onMount(() => {
        const unsubscribe = onGameEvent((event) => {
            switch (event.type) {
                case 'MATCH_VICTORY':
                    showVictory(event.teamId)
                    playSound('winner')
                    break
                case 'MATCH_VICTORY_UNDONE':
                    hideVictory()
                    break
                case 'MATCH_FINALIZED':
                    MATCH_FINALIZED_LISTENERS.forEach((run) => run(event.winnerId))
                    break
            }
        })
        onCleanup(unsubscribe)
    })

    // El anuncio no puede sobrevivir al ganador: en una partida compartida el estado también cambia
    // sin eventos (otro la reinicia, se pasa a una nueva, se vuelve a la local).
    createEffect(() => {
        if (!gameState.winner) hideVictory()
    })

    // Los puntos de otros dispositivos también suenan (el ganador ya tiene su propio sonido).
    onCleanup(onRemoteCommand((cmd) => {
        if (cmd.type === 'ADD_POINTS' && !gameState.finished) playSound('add')
        if (cmd.type === 'REMOVE_POINTS') playSound('remove')
    }))
}
