import { createEffect } from 'solid-js'
import { roomState } from '@/infrastructure/adapters/roomController'
import { requestConfirm } from '@/ui/store/confirmStore'
import ScoreKeeper from './ScoreKeeper'
import VictoryModal from './VictoryModal'
import SettingsPanel from './settings/SettingsPanel'
import HistoryPanel from './history/HistoryPanel'
import SharePanel from './room/SharePanel'
import ConfirmDialog from './ConfirmDialog'

const App = () => {
    // Avisos de la partida compartida (link vencido, sin conexión al crearla, etc.).
    createEffect(() => {
        if (roomState.notice) requestConfirm({ message: roomState.notice.message })
    })

    return (
        <>
            <div id="referenceDrag"></div>
            <main class="table">
                <ScoreKeeper />
            </main>
            <VictoryModal />
            <SettingsPanel />
            <HistoryPanel />
            <SharePanel />
            <ConfirmDialog />
        </>
    )
}

export default App
