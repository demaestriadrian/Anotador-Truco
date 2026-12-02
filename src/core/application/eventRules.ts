// Reglas de eventos de dominio (lógica de negocio).
//
// El "cuándo emitir un evento" (victoria, finalización) es una REGLA, no una decisión de la UI. Los
// fósforos no necesitan eventos: la mesa se deriva del puntaje (ver `reconcileZone`). Cada regla examina la transición de estado (prev → next snapshot) y, si hace falta, el
// comando que la provocó, y devuelve los eventos de dominio que correspondan.
//
// OCP: agregar una regla nueva (otra etapa del ciclo de vida, etc.) = sumar
// una entrada a DEFAULT_EVENT_RULES, sin tocar las reglas existentes ni el loop del engine.
import type { Command, GameSnapshot, GameEvent } from '@/core/ports/types'

export interface GameEventRule {
    evaluate(prev: GameSnapshot, next: GameSnapshot, cmd: Command): GameEvent[]
}

// Victoria alcanzada / re-anunciada: cualquier intento de SUMAR que deje un ganador emite el aviso.
// Cubre dos casos con la misma regla: (1) el primer cruce del límite (null → equipo) y (2) seguir
// intentando sumar con la partida ya ganada (el core bloquea el punto, pero igual re-emite el aviso
// para que el modal vuelva a aparecer). NO finaliza ni borra nada: solo avisa (doble validación).
export const VictoryRule: GameEventRule = {
    evaluate: (_prev, next, cmd) =>
        cmd.type === 'ADD_POINTS' && next.winner !== null
            ? [{ type: 'MATCH_VICTORY', teamId: next.winner } as const]
            : [],
}

// Se deshizo el punto del ganador (winner → null por un REMOVE_POINTS). El guard de comando evita
// que esto también dispare al finalizar (que igualmente lleva winner → null).
export const VictoryUndoneRule: GameEventRule = {
    evaluate: (prev, next, cmd) =>
        prev.winner !== null && next.winner === null && cmd.type === 'REMOVE_POINTS'
            ? [{ type: 'MATCH_VICTORY_UNDONE', teamId: prev.winner } as const]
            : [],
}

// Finalización confirmada: disparada por el comando explícito FINALIZE_MATCH. Lleva el ganador previo
// (el que estaba vigente antes del reset) para que el pipeline de finalización lo conozca.
export const MatchFinalizedRule: GameEventRule = {
    evaluate: (prev, _next, cmd) =>
        cmd.type === 'FINALIZE_MATCH' && prev.winner !== null
            ? [{ type: 'MATCH_FINALIZED', winnerId: prev.winner } as const]
            : [],
}

// Conjunto de reglas activo por defecto. Agregar una etapa nueva del ciclo de vida = sumar acá la
// regla, sin tocar las existentes ni el engine.
export const DEFAULT_EVENT_RULES: GameEventRule[] = [
    VictoryRule,
    VictoryUndoneRule,
    MatchFinalizedRule,
]
