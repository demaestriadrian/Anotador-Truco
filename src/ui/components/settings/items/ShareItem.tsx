import { createSignal } from 'solid-js'
import Share2 from 'lucide-solid/icons/share-2'
import { compartirPartida, roomState } from '@/infrastructure/adapters/roomController'
import { openShare } from '@/ui/store/sharePanelStore'
import { SettingsNavRow } from '../SettingsRow'

// Ítem: compartir la partida. La primera vez crea la sala; después solo vuelve a mostrar los links.
const ShareItem = () => {
    const [creating, setCreating] = createSignal(false)

    const share = async () => {
        if (creating()) return
        if (!roomState.room) {
            setCreating(true)
            const created = await compartirPartida()
            setCreating(false)
            if (!created) return
        }
        openShare()
    }

    return (
        <SettingsNavRow
            icon={Share2}
            label={roomState.room ? 'Invitar' : 'Compartir partida'}
            hint={creating() ? 'Creando…' : 'Para anotar o ver desde otro celular'}
            onClick={share}
        />
    )
}

export default ShareItem
