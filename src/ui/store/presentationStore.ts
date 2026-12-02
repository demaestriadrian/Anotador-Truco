import { createStore, produce } from 'solid-js/store'
import { faseVisible, puntosDeFase } from '@/core/domain/constants'

export type Zone = 'A' | 'B'

// 31 fósforos: 30 para el máximo en mesa (ambos equipos en 15 malas = 15 + 15) + 1 de respaldo
// para poder anotar el punto del ganador cuando ambos están en 15.
const TOTAL_MATCHES = 31

export interface MatchStickData {
    id: string
    variationRotation: number
    zone: 'storage' | 'A' | 'B'
    slotIndex: number | null
}

interface PresentationState {
    matches: MatchStickData[]
    matchstickSize: { width: number; height: number } | null
    // Sube cada vez que el tablero se reacomoda, aunque los fósforos midan lo mismo.
    layoutVersion: number
}

const generateInitialMatches = (): MatchStickData[] => {
    return Array.from({ length: TOTAL_MATCHES }, () => ({
        id: crypto.randomUUID(),
        variationRotation: (Math.random() - 0.5) * 10,
        zone: 'storage' as const,
        slotIndex: null,
    }))
}

const [presentationState, setPresentationState] = createStore<PresentationState>({
    matches: generateInitialMatches(),
    matchstickSize: null,
    layoutVersion: 0,
})

/**
 * Mueve un fósforo a una zona destino.
 * Solo maneja estado de presentación (zone/slotIndex + cascada).
 * Los puntos los maneja el core via solidGameController.
 */
export const moveMatchstick = (id: string, toZone: 'storage' | 'A' | 'B') => {
    setPresentationState(produce((state) => {
        const match = state.matches.find(m => m.id === id)
        if (!match) return

        const fromZone = match.zone
        const fromSlot = match.slotIndex

        if (fromZone === toZone) return

        // Cascada: desplaza índices de fósforos posteriores en el equipo origen
        if (fromZone === 'A' || fromZone === 'B') {
            if (fromSlot !== null) {
                state.matches
                    .filter(m => m.zone === fromZone && m.slotIndex !== null && m.slotIndex > fromSlot)
                    .forEach(m => { m.slotIndex!-- })
            }
        }

        if (toZone === 'storage') {
            match.zone = 'storage'
            match.slotIndex = null
        } else {
            const count = state.matches.filter(m => m.zone === toZone && m.slotIndex !== null).length
            if (count >= 15) return
            match.zone = toZone
            match.slotIndex = count
        }
    }))
}

// Ids cuyo PRÓXIMO reposicionamiento debe ser instantáneo (sin animación). Estado transitorio
// de presentación; lo consume el efecto reactivo de cada fósforo en `createMatchstickLogic`.
const instantSnap = new Set<string>()

/** Devuelve true si el fósforo debía reposicionarse al instante y lo marca como consumido. */
export const consumeInstantSnap = (id: string): boolean => instantSnap.delete(id)

/**
 * Vacía los fósforos de una zona de puntaje: los devuelve al depósito.
 * Solo presentación (no toca el puntaje del core). `animate=false` reposiciona al instante.
 */
export const clearZone = (zone: 'A' | 'B', animate = true) => {
    setPresentationState(produce((state) => {
        for (const m of state.matches) {
            if (m.zone !== zone) continue
            if (!animate) instantSnap.add(m.id)
            m.zone = 'storage'
            m.slotIndex = null
        }
    }))
}

/** Último fósforo del depósito (el último en el array). */
export const lastInStorage = (): string | undefined =>
    [...presentationState.matches].reverse().find(m => m.zone === 'storage')?.id

/** Último fósforo de una zona de puntaje: el de mayor slotIndex. */
export const lastInZone = (zone: Zone): string | undefined =>
    presentationState.matches
        .filter(m => m.zone === zone && m.slotIndex !== null)
        .reduce<{ id: string; slotIndex: number } | undefined>(
            (best, m) => (best && best.slotIndex >= m.slotIndex! ? best : { id: m.id, slotIndex: m.slotIndex! }),
            undefined,
        )?.id

const countInZone = (zone: Zone): number =>
    presentationState.matches.filter(m => m.zone === zone && m.slotIndex !== null).length

// Fósforo que el usuario tiene en la mano mientras se despacha su comando: la reconciliación lo
// prefiere, así el que queda en la mesa (o vuelve al depósito) es el arrastrado y no otro.
let preferredId: string | undefined

/** Ejecuta `action` prefiriendo mover el fósforo `id` en las reconciliaciones que provoque. */
export const withPreferredMatchstick = (id: string, action: () => void) => {
    preferredId = id
    try {
        action()
    } finally {
        preferredId = undefined
    }
}

/**
 * Lleva los fósforos de una zona a los que corresponden al puntaje. La mesa se DERIVA del core: da
 * lo mismo si el punto lo anotó un gesto, un arrastre u otro dispositivo.
 *
 * Al entrar a las buenas (15→16) la zona se vacía y vuelve a contar desde 1; en cualquier otro caso
 * alcanza con sumar o sacar los que falten (incluido volver de 16 a 15, que la rellena).
 */
export const reconcileZone = (zone: Zone, prevScore: number, nextScore: number, animate = true) => {
    if (faseVisible(prevScore) === 'malas' && faseVisible(nextScore) === 'buenas') clearZone(zone, animate)

    const target = puntosDeFase(nextScore)

    // Cada vuelta mueve exactamente un fósforo; si no pudo mover ninguno, corta.
    for (let count = countInZone(zone); count !== target;) {
        const adding = count < target
        const preferredInZone = presentationState.matches.find(m => m.id === preferredId)?.zone === zone
        const id = preferredId !== undefined && preferredInZone !== adding
            ? preferredId
            : adding ? lastInStorage() : lastInZone(zone)
        if (!id) return
        // Vale para un solo movimiento: si no, al pasar de un equipo a otro podría volver al origen.
        if (id === preferredId) preferredId = undefined

        if (!animate) instantSnap.add(id)
        moveMatchstick(id, adding ? zone : 'storage')

        const after = countInZone(zone)
        if (after === count) return
        count = after
    }
}

/** Registra un cambio de layout del tablero: cada fósforo se reubica en su lugar. */
export const updateBoardLayout = (size: { width: number; height: number }) => {
    setPresentationState(produce((state) => {
        state.matchstickSize = size
        state.layoutVersion++
    }))
}

export { presentationState }
