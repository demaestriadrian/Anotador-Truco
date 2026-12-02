import { createEffect, createSignal, For, on, Show } from 'solid-js'
import { renderSVG } from 'uqr'
import Copy from 'lucide-solid/icons/copy'
import RefreshCw from 'lucide-solid/icons/refresh-cw'
import Share2 from 'lucide-solid/icons/share-2'
import X from 'lucide-solid/icons/x'
import { puedeAdministrar, regenerarLink, roomState, roomUrl } from '@/infrastructure/adapters/roomController'
import { ROLES, type Role } from '@/core/domain/permissions'
import { requestConfirm } from '@/ui/store/confirmStore'
import { closeShare, shareOpen } from '@/ui/store/sharePanelStore'
import { roleLabel } from './roleLabel'

/**
 * Panel para compartir la partida: drawer por encima de configuraciones. Cada permiso tiene su
 * propio link; se elige cuál dar y se pasa por QR, copiando o con el menú del sistema.
 * Solo aparecen los links que el servidor le mandó a este dispositivo.
 */
const SharePanel = () => {
    const [selected, setSelected] = createSignal<Role>('view')
    const [copied, setCopied] = createSignal(false)

    const tokens = () => roomState.room?.tokens ?? {}
    const roles = () => ROLES.filter(role => tokens()[role])
    // El elegido puede no estar entre los que este dispositivo puede compartir.
    const role = () => roles().includes(selected()) ? selected() : roles()[0]
    const url = () => {
        const token = role() && tokens()[role()]
        return token ? roomUrl(token) : undefined
    }

    // El aviso de "copiado" es de un link puntual: si cambia, deja de ser cierto.
    createEffect(on(url, () => setCopied(false)))

    // Salir de la sala (o que se venza) deja el panel sin nada que mostrar.
    createEffect(() => {
        if (!roomState.room) closeShare()
    })

    const copy = async (text: string) => {
        try {
            await navigator.clipboard.writeText(text)
            setCopied(true)
        } catch {
            requestConfirm({ message: 'El navegador no dejó copiar el link. Compartilo con el código QR.' })
        }
    }

    const share = (text: string) =>
        // Cancelar el menú del sistema rechaza la promesa: no es un error.
        navigator.share({ title: 'Partida de Truco', url: text }).catch(() => {})

    const regenerate = (target: Role) => requestConfirm({
        message: `¿Cambiar el link "${roleLabel(target)}"? El actual deja de funcionar y quienes entraron con él quedan afuera.`,
        onConfirm: () => regenerarLink(target),
    })

    return (
        <Show when={shareOpen()}>
            <div class="history-overlay" style={{ 'touch-action': 'none' }} onClick={closeShare}>
                <div class="settings-card" onClick={(e) => e.stopPropagation()}>
                    <header class="settings-card__header">
                        <h2 class="settings-card__title">Compartir</h2>
                        <button class="settings-card__close" aria-label="Cerrar" onClick={closeShare}>
                            <X size={16} />
                        </button>
                    </header>

                    <div class="settings-card__items">
                        <Show when={url()} fallback={<p class="history-empty">Conectando…</p>}>
                            {(link) => (
                                <div class="share">
                                    <div class="share__roles" role="radiogroup" aria-label="Qué puede hacer quien entre">
                                        <For each={roles()}>
                                            {(option) => (
                                                <button
                                                    class="share__role"
                                                    classList={{ 'share__role--active': option === role() }}
                                                    role="radio"
                                                    aria-checked={option === role()}
                                                    onClick={() => setSelected(option)}
                                                >
                                                    {roleLabel(option)}
                                                </button>
                                            )}
                                        </For>
                                    </div>

                                    <div class="share__qr" innerHTML={renderSVG(link(), { border: 2 })} />

                                    <div class="share__actions">
                                        <button class="settings-btn settings-btn--with-icon" onClick={() => copy(link())}>
                                            <Copy size={16} /> {copied() ? 'Copiado' : 'Copiar link'}
                                        </button>
                                        <Show when={'share' in navigator}>
                                            <button class="settings-btn settings-btn--with-icon" onClick={() => share(link())}>
                                                <Share2 size={16} /> Enviar
                                            </button>
                                        </Show>
                                    </div>

                                    <Show when={puedeAdministrar()}>
                                        <button
                                            class="settings-btn settings-btn--with-icon share__regenerate"
                                            onClick={() => regenerate(role())}
                                        >
                                            <RefreshCw size={16} /> Cambiar este link
                                        </button>
                                    </Show>
                                </div>
                            )}
                        </Show>
                    </div>
                </div>
            </div>
        </Show>
    )
}

export default SharePanel
