// Pipeline de finalización de partida (Observer + registro, OCP).
// Los fósforos no se recogen acá: la mesa se deriva del puntaje, que ya quedó en 0.
//
// Al confirmar "Nueva Partida", el core emite MATCH_FINALIZED y el puente recorre este registro,
// corriendo cada listener de forma INDEPENDIENTE. Agregar una reacción nueva (historial, sonido,
// estadísticas) = sumar una entrada acá; no se toca el core, el puente ni los listeners existentes.
import type { TeamId } from '@/core/domain/constants'
import { hideVictory } from '@/ui/store/victoryStore'

export type MatchFinalizedListener = (winnerId: TeamId) => void

// Cierra el modal de victoria.
const closeModalListener: MatchFinalizedListener = () => hideVictory()

export const MATCH_FINALIZED_LISTENERS: MatchFinalizedListener[] = [
    closeModalListener,
    // 🔌 Futuro (sin modificar el core): cada uno es un módulo aparte que se agrega acá.
    // guardarEnHistorialListener,
    // reproducirSonidoVictoriaListener,
    // enviarEstadisticasListener,
]
