import { gameState } from '@/infrastructure/adapters/solidGameController'
import { createScoreboardGestures } from '@/ui/hooks/createScoreboardGestures'
import { createBoardLayout } from '@/ui/hooks/createBoardLayout'
import { createBoardSync } from '@/ui/hooks/createBoardSync'
import { createMatchLifecycleBridge } from '@/ui/hooks/createMatchLifecycleBridge'
import PointSection from './PointSection'
import MatchStickStorage from './MatchStickStorage'
import TeamName from './TeamName'
import Separator from './Separator'
import ScoreReference from './ScoreReference'
import RoomBadge from './RoomBadge'
import { QuickActionButton, SettingsButton } from './ActionButtons'

const ScoreKeeper = () => {
    let rootRef: HTMLDivElement | undefined

    // Gestos de puntaje (tap/click) y arrastre asistido sobre toda la zona de juego.
    createScoreboardGestures(() => rootRef)

    // Reubica los fósforos cuando el tablero cambia de tamaño.
    createBoardLayout(() => rootRef)

    // Acomoda los fósforos según el puntaje del core (incluida la partida restaurada al abrir).
    createBoardSync()

    // Reacciona al ciclo de vida de la partida (victoria / deshacer / finalización).
    createMatchLifecycleBridge()

    return (
        <div class="scorekeeper" ref={rootRef}>
            {/* Grid de 2 filas (ver scorekeeper.css): arriba los indicadores de fase, abajo los
                nombres y el límite, alineados contra la línea inferior. */}
            <header class="score-header">
                <ScoreReference teamId="team_a" />
                <ScoreReference teamId="team_b" />

                <TeamName teamId="team_a" />

                <div class="max-score">{gameState.limit}</div>

                <TeamName teamId="team_b" />
            </header>

            <Separator orientation="horizontal" />

            <div class="points">
                <PointSection team="A" />
                <Separator orientation="vertical" />
                <PointSection team="B" />
                <RoomBadge />
            </div>
            {/* Fila inferior: acción rápida | depósito | configuraciones. En pantallas grandes
                los botones se reposicionan (CSS) arriba y el depósito recupera todo el ancho. */}
            <div class="bottom-bar">
                <QuickActionButton />
                <MatchStickStorage />
                <SettingsButton />
            </div>
        </div>
    )
}

export default ScoreKeeper
