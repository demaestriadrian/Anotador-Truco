// Bloqueo del zoom táctil de la página. En iPhone, Safari y Chrome (que usa el mismo motor) ignoran
// `user-scalable=no`, y anotar rápido o restar con dos dedos les parece un doble toque o un pellizco.
// Acompaña al `touch-action` de index.css, que por sí solo no alcanza ahí.

// Dos toques más seguidos que esto son un "doble toque" para el navegador.
const DOUBLE_TAP_MS = 350

const ZOOMED_CLASS = 'page-zoomed'

/** Si la página igual quedó ampliada no se bloquea nada: si no, no habría forma de achicarla. */
const isZoomed = () => (window.visualViewport?.scale ?? 1) > 1.01

const prevent = (e: Event) => {
    if (e.cancelable && !isZoomed()) e.preventDefault()
}

const onMultiTouch = (e: TouchEvent) => {
    if (e.touches.length > 1) prevent(e)
}

let lastTouchEnd = -Infinity

// Solo sobre el tablero, que funciona con Pointer Events: cancelar el touchend anula el click, así
// que los botones y los campos quedan afuera.
const onTouchEnd = (e: TouchEvent) => {
    const isRepeated = e.timeStamp - lastTouchEnd < DOUBLE_TAP_MS
    lastTouchEnd = e.timeStamp

    const target = e.target as Element | null
    if (isRepeated && target?.closest('.table') && !target.closest('button, input')) prevent(e)
}

export const blockPageZoom = () => {
    // `passive: false`: sin eso el navegador ignora el preventDefault de los eventos táctiles.
    const options = { passive: false, capture: true }

    // Pellizco: los `gesture*` son propios de WebKit.
    document.addEventListener('gesturestart', prevent, options)
    document.addEventListener('gesturechange', prevent, options)
    document.addEventListener('touchstart', onMultiTouch, options)
    document.addEventListener('touchmove', onMultiTouch, options)
    document.addEventListener('touchend', onTouchEnd, options)

    const syncZoomed = () => document.documentElement.classList.toggle(ZOOMED_CLASS, isZoomed())
    window.visualViewport?.addEventListener('resize', syncZoomed)
    syncZoomed()
}
