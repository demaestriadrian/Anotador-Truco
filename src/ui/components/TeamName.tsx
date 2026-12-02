import { createSignal, onCleanup } from 'solid-js'
import { gameState, cambiarNombre } from '@/infrastructure/adapters/solidGameController'
import { puedeAnotar } from '@/infrastructure/adapters/roomController'
import { MAX_NOMBRE, NOMBRES_POR_DEFECTO, type TeamId } from '@/core/domain/constants'
import '@/ui/styles/scorekeeper.css'

interface TeamNameProps {
    teamId: TeamId
}

// Espera tras la última tecla antes de confirmar el nombre (un comando por palabra, no por letra).
const COMMIT_DELAY = 400

const TeamName = (props: TeamNameProps) => {
    // Borrador mientras se edita; null = se muestra el nombre del core (que puede cambiar solo).
    const [draft, setDraft] = createSignal<string | null>(null)
    let timer: ReturnType<typeof setTimeout> | undefined

    const porDefecto = () => NOMBRES_POR_DEFECTO[props.teamId]
    // Con el nombre por defecto el input queda vacío, para que se vea el placeholder.
    const actual = () => {
        const name = gameState.teams[props.teamId].name
        return name.toLowerCase() === porDefecto().toLowerCase() ? '' : name
    }

    const commit = () => {
        clearTimeout(timer)
        const value = draft()
        if (value === null) return
        const name = value.trim() || porDefecto()
        if (name !== gameState.teams[props.teamId].name) cambiarNombre(props.teamId, name)
    }

    onCleanup(() => clearTimeout(timer))

    return (
        <div class={`team-name-container team-${props.teamId === 'team_a' ? 'A' : 'B'}`}>
            <input
                type="text"
                class="team-name-input"
                placeholder={porDefecto().toUpperCase()}
                value={draft() ?? actual()}
                onInput={(e) => {
                    setDraft(e.currentTarget.value)
                    clearTimeout(timer)
                    timer = setTimeout(commit, COMMIT_DELAY)
                }}
                onBlur={() => {
                    commit()
                    setDraft(null)
                }}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                maxLength={MAX_NOMBRE}
                disabled={!puedeAnotar(props.teamId)}
            />
        </div>
    )
}

export default TeamName
