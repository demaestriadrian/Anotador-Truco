import { createSignal } from 'solid-js'
import { unirseConLink } from '@/infrastructure/adapters/roomController'
import { requestConfirm } from '@/ui/store/confirmStore'
import { closeSettings } from '@/ui/store/settingsPanelStore'

// Ítem: entrar a una partida pegando su link. Hace falta en la app instalada, donde un link recibido
// se abre en el navegador y no acá.
const JoinItem = () => {
    const [link, setLink] = createSignal('')

    const join = (e: SubmitEvent) => {
        e.preventDefault()
        if (unirseConLink(link())) closeSettings()
        else requestConfirm({ message: 'Ese no es un link de partida. Copialo completo y volvé a pegarlo.' })
    }

    return (
        <form class="join-room" onSubmit={join}>
            <input
                class="join-room__input"
                type="text"
                inputmode="url"
                autocomplete="off"
                placeholder="Pegá un link para entrar"
                aria-label="Link de la partida"
                value={link()}
                onInput={(e) => setLink(e.currentTarget.value)}
            />
            <button class="settings-btn" disabled={!link().trim()}>Entrar</button>
        </form>
    )
}

export default JoinItem
