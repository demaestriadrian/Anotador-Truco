import { Show } from 'solid-js'
import { roomState } from '@/infrastructure/adapters/roomController'
import { roleLabel } from './room/roleLabel'

/**
 * Etiqueta de partida compartida sobre el tablero: qué puede hacer este dispositivo o, si se cortó
 * la conexión, por qué no responde. En una partida local no aparece.
 */
const RoomBadge = () => (
    <Show when={roomState.room}>
        {(room) => (
            <div class="room-badge" classList={{ 'room-badge--offline': !room().online }} role="status">
                <Show when={room().online && room().role} fallback={room().role ? 'Reconectando…' : 'Conectando…'}>
                    {(role) => roleLabel(role())}
                </Show>
            </div>
        )}
    </Show>
)

export default RoomBadge
