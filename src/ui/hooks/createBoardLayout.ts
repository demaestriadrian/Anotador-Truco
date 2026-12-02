import { onCleanup, onMount } from 'solid-js'
import { updateBoardLayout } from '@/ui/store/presentationStore'

// Elementos cuyo tamaño determina dónde cae cada slot respecto del depósito. No alcanza con medir
// un slot: si solo cambia el alto (las barras de Safari, por ejemplo) los slots se mueven sin
// cambiar de tamaño.
const OBSERVED = '.score-header, .points, .containerMatchstick, .matchstickStorage'

/**
 * Avisa a los fósforos cuando el CSS reacomoda el tablero. Los slots se ubican solos, pero los
 * fósforos se posicionan con transforms en px: hay que recalcularlos ante cada cambio de layout.
 */
export const createBoardLayout = (getRoot: () => HTMLElement | undefined) => {
    onMount(() => {
        const root = getRoot()
        const slot = root?.querySelector<HTMLElement>('.matchstickPosition[data-rotation="0"]')
        if (!root || !slot) return

        const measure = () => {
            // El slot sin rotar: su rect coincide con su tamaño, con decimales incluidos.
            const { width, height } = slot.getBoundingClientRect()
            if (width && height) updateBoardLayout({ width, height })
        }

        const observer = new ResizeObserver(measure)
        observer.observe(root)
        root.querySelectorAll(OBSERVED).forEach((el) => observer.observe(el))
        onCleanup(() => observer.disconnect())

        measure()
    })
}
