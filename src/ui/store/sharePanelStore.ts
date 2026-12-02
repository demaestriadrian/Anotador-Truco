import { createSignal } from 'solid-js'

// Estado de PRESENTACIÓN del panel para compartir la partida (mismo patrón que historyPanelStore).
const [shareOpen, setShareOpen] = createSignal(false)

export { shareOpen }

export const openShare = () => setShareOpen(true)

export const closeShare = () => setShareOpen(false)
