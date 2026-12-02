import LogOut from 'lucide-solid/icons/log-out'
import { salirDeSala } from '@/infrastructure/adapters/roomController'
import { requestConfirm } from '@/ui/store/confirmStore'
import SettingsRow from '../SettingsRow'

// Ítem: salir de la partida compartida. Pide confirmación porque para volver hace falta el link.
const LeaveRoomItem = () => {
    const leave = () => requestConfirm({
        message: '¿Salir de la partida compartida? Sigue para los demás; para volver vas a necesitar el link.',
        onConfirm: salirDeSala,
    })

    return (
        <SettingsRow icon={LogOut} label="Salir" hint="Vuelve a la partida de este celular" onActivate={leave}>
            <button class="settings-btn" onClick={leave}>Salir</button>
        </SettingsRow>
    )
}

export default LeaveRoomItem
