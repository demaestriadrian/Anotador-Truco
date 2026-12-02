import { beforeEach, describe, expect, it } from 'vitest'
import {
    clearZone,
    lastInStorage,
    presentationState,
    reconcileZone,
    withPreferredMatchstick,
    type Zone,
} from '@/ui/store/presentationStore'

// Slots ocupados de una zona, ordenados: deben ser siempre 0..n-1, sin huecos ni repetidos.
const slots = (zone: Zone) =>
    presentationState.matches.filter(m => m.zone === zone).map(m => m.slotIndex!).sort((a, b) => a - b)
const hasta = (n: number) => Array.from({ length: n }, (_, i) => i)
const buscar = (id: string) => presentationState.matches.find(m => m.id === id)!

beforeEach(() => {
    clearZone('A')
    clearZone('B')
})

describe('reconcileZone', () => {
    it.each([
        ['suma un punto', 4, 5, 5],
        ['resta un punto', 5, 4, 4],
        ['completa las malas', 14, 15, 15],
        ['entra a las buenas', 15, 16, 1],
        ['vuelve a las malas', 16, 15, 15],
        ['completa las buenas', 29, 30, 15],
        ['reinicia desde las buenas', 22, 0, 0],
        ['salta varios puntos de golpe', 3, 20, 5],
    ])('%s (%i → %i)', (_caso, prev, next, fosforos) => {
        reconcileZone('A', 0, prev)
        reconcileZone('A', prev, next)
        expect(slots('A')).toEqual(hasta(fosforos))
    })

    it('alcanzan los fósforos con ambos equipos en 15 y uno entrando a las buenas', () => {
        reconcileZone('A', 0, 15)
        reconcileZone('B', 0, 15)
        withPreferredMatchstick(lastInStorage()!, () => reconcileZone('A', 15, 16))
        expect(slots('A')).toEqual([0])
        expect(slots('B')).toEqual(hasta(15))
    })

    it('coloca el fósforo arrastrado, no otro', () => {
        const id = presentationState.matches[0].id
        withPreferredMatchstick(id, () => reconcileZone('B', 0, 1))
        expect(buscar(id)).toMatchObject({ zone: 'B', slotIndex: 0 })
    })

    it('devuelve el fósforo arrastrado y corre los siguientes', () => {
        reconcileZone('A', 0, 5)
        const id = presentationState.matches.find(m => m.zone === 'A' && m.slotIndex === 1)!.id
        withPreferredMatchstick(id, () => reconcileZone('A', 5, 4))
        expect(buscar(id).zone).toBe('storage')
        expect(slots('A')).toEqual(hasta(4))
    })

    it('pasa el mismo fósforo de un equipo al otro', () => {
        reconcileZone('A', 0, 5)
        reconcileZone('B', 0, 2)
        const id = presentationState.matches.find(m => m.zone === 'A' && m.slotIndex === 1)!.id
        withPreferredMatchstick(id, () => {
            reconcileZone('B', 2, 3)
            reconcileZone('A', 5, 4)
        })
        expect(buscar(id)).toMatchObject({ zone: 'B', slotIndex: 2 })
        expect(slots('A')).toEqual(hasta(4))
        expect(slots('B')).toEqual(hasta(3))
    })

    it('pasar la única buena al otro equipo rellena las malas', () => {
        reconcileZone('A', 0, 16)
        const id = presentationState.matches.find(m => m.zone === 'A')!.id
        withPreferredMatchstick(id, () => {
            reconcileZone('B', 0, 1)
            reconcileZone('A', 16, 15)
        })
        expect(buscar(id).zone).toBe('B')
        expect(slots('A')).toEqual(hasta(15))
    })
})
