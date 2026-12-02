// Partida compartida del lado de la app: crearla, entrar con un link, salir, y qué se puede hacer.
//
// Cambia la sesión que mira `solidGameController`; la UI del marcador no se entera de si la partida
// es local o compartida, salvo por las preguntas de permiso de acá (`puedeAnotar`, etc.).
import { createStore } from 'solid-js/store'

import { RemoteGameSession, type RoomLink } from '@/infrastructure/adapters/remoteGameSession'
import { gameState, localEngine, setSession } from '@/infrastructure/adapters/solidGameController'
import { parseMatchState } from '@/core/application/validation'
import { canManage, canScore, canStartNewMatch, ROLES, type Role } from '@/core/domain/permissions'
import { NOMBRES_POR_DEFECTO, type TeamId } from '@/core/domain/constants'
import type { PersistedMatchState } from '@/core/ports/persistence'
import type { CreatedRoom, RoomErrorCode, RoomTokens } from '@/core/ports/protocol'
import type { RoomCommand } from '@/core/ports/types'

// En desarrollo el servidor corre en la misma máquina que la app (también al abrirla desde un
// celular de la red). Sin URL configurada, compartir no se ofrece.
const SERVER_URL: string = import.meta.env.VITE_ROOMS_URL
    ?? (import.meta.env.DEV ? `http://${location.hostname}:8787` : '')

export const salasDisponibles = SERVER_URL !== ''

interface RoomState {
    room: { id: string; role: Role | null; online: boolean; tokens: RoomTokens } | null
    notice: { message: string } | null    // aviso para el usuario (objeto nuevo en cada aviso)
}

const [state, setState] = createStore<RoomState>({ room: null, notice: null })
export const roomState = state

const avisar = (message: string) => {
    // Un aviso igual al anterior también tiene que verse: sin el null, el store no notaría el cambio.
    setState('notice', null)
    setState('notice', { message })
}

const ERRORES: Record<RoomErrorCode, string> = {
    'version': 'Hay una versión nueva de la app. Cerrala y volvé a abrirla para entrar a la partida.',
    'token': 'Este link ya no sirve. Pedile uno nuevo a quien creó la partida.',
    'not-found': 'Esta partida compartida ya no existe.',
    'bad-message': 'Se cortó la partida compartida por un error. Volvé a entrar con el link.',
}

// ─── Permisos ───
// Sin sala, todo permitido. En una sala, lo que diga el link y solo con conexión.

const permite = (regla: (role: Role) => boolean): boolean =>
    !state.room || (state.room.online && state.room.role !== null && regla(state.room.role))

export const puedeAnotar = (teamId: TeamId) => permite(role => canScore(role, teamId))
export const puedeAdministrar = () => permite(canManage)
export const puedeEmpezarOtra = () => permite(role => canStartNewMatch(role, gameState.finished))

// ─── Links ───

// El permiso viaja en el hash: el navegador no se lo manda a ningún servidor.
export const roomUrl = (token: string) => `${location.origin}/#/sala/${state.room?.id}/${token}`

const parseLink = (text: string): RoomLink | null => {
    const match = /#\/sala\/([\w-]{12})\/([\w-]{22})\s*$/.exec(text)
    return match && { roomId: match[1], token: match[2] }
}

// ─── Sala recordada ───
// Para volver a ella al reabrir la app, que arranca sin el link.

const STORAGE_KEY = 'anotador-truco/room'

interface SavedRoom extends RoomLink { role: Role | null; match: PersistedMatchState | null }

const loadRoom = (): SavedRoom | null => {
    try {
        const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<SavedRoom> | null
        if (typeof raw?.roomId !== 'string' || typeof raw.token !== 'string') return null
        return {
            roomId: raw.roomId,
            token: raw.token,
            role: ROLES.find(r => r === raw.role) ?? null,
            match: parseMatchState(raw.match),
        }
    } catch {
        return null
    }
}

const saveRoom = (room: SavedRoom | null) => {
    try {
        if (room) localStorage.setItem(STORAGE_KEY, JSON.stringify(room))
        else localStorage.removeItem(STORAGE_KEY)
    } catch {
        // Storage bloqueado: la sala sigue andando, pero no se recuerda al reabrir.
    }
}

// ─── Entrar y salir ───

let session: RemoteGameSession | null = null

const remoteListeners = new Set<(cmd: RoomCommand) => void>()

/** Avisa cuando OTRO dispositivo anota (los propios ya los maneja el gesto que los hizo). */
export const onRemoteCommand = (fn: (cmd: RoomCommand) => void) => {
    remoteListeners.add(fn)
    return () => { remoteListeners.delete(fn) }
}

const entrar = (link: RoomLink, known: { role: Role | null; match: PersistedMatchState | null }) => {
    session?.stop()
    let token = link.token

    const next = new RemoteGameSession(link, SERVER_URL, {
        onOnline: (role, tokens) => setState('room', { role, tokens, online: true }),
        onOffline: () => setState('room', 'online', false),
        onTokens: (tokens) => {
            setState('room', 'tokens', tokens)
            // Pudo regenerarse el link propio: el nuevo es el que sirve para volver.
            const role = state.room?.role
            token = (role && tokens[role]) ?? token
            guardar()
        },
        onMoved: (moved) => entrar(moved, {
            role: state.room?.role ?? null,
            // Los nombres quedan; el resto lo completa el servidor al conectar.
            match: partidaNueva(next.getPersistedState()),
        }),
        onFatal: (code) => {
            salirDeSala()
            avisar(ERRORES[code])
        },
        onRemoteCommand: (cmd) => remoteListeners.forEach(fn => fn(cmd)),
    }, known.match ?? undefined)

    const guardar = () => saveRoom({
        roomId: link.roomId, token, role: state.room?.role ?? null, match: next.getPersistedState(),
    })

    session = next
    // Reemplaza la sala entera: los links de la anterior no se mezclan con los de esta.
    setState('room', null)
    setState('room', { id: link.roomId, role: known.role, online: false, tokens: {} })
    setSession(next)
    next.subscribe(guardar)
    guardar()
    next.start()
}

const partidaNueva = ({ teams, limit }: PersistedMatchState): PersistedMatchState => ({
    teams: {
        team_a: { name: teams.team_a.name || NOMBRES_POR_DEFECTO.team_a, score: 0 },
        team_b: { name: teams.team_b.name || NOMBRES_POR_DEFECTO.team_b, score: 0 },
    },
    limit,
})

/** Crea una sala con la partida local tal como está. Devuelve si se pudo. */
export const compartirPartida = async (): Promise<boolean> => {
    const match = localEngine.getPersistedState()
    try {
        const res = await fetch(`${SERVER_URL}/rooms`, { method: 'POST', body: JSON.stringify(match) })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const { roomId, token } = await res.json() as CreatedRoom
        entrar({ roomId, token }, { role: 'full', match })
        return true
    } catch {
        avisar('No se pudo compartir la partida. Revisá la conexión y probá de nuevo.')
        return false
    }
}

/** Entra a una partida con el link que pegó el usuario. Devuelve si el link tenía sentido. */
export const unirseConLink = (text: string): boolean => {
    const link = parseLink(text)
    if (link) entrar(link, { role: null, match: null })
    return link !== null
}

/** Vuelve a la partida local, que quedó como estaba. La compartida sigue para los demás. */
export const salirDeSala = () => {
    session?.stop()
    session = null
    saveRoom(null)
    setState('room', null)
    setSession(localEngine)
}

export const regenerarLink = (role: Role) => session?.rotateLink(role)

// ─── Arranque ───

const abrirLinkDeLaUrl = (): boolean => {
    const link = parseLink(location.hash)
    if (!link) return false
    // El link es una credencial: no queda a la vista ni en el historial.
    history.replaceState(null, '', location.pathname + location.search)
    entrar(link, { role: null, match: null })
    return true
}

/** Entra a la sala del link con que se abrió la app o, si no hay, a la que se estaba usando. */
export const iniciarSalas = () => {
    if (!salasDisponibles) return
    window.addEventListener('hashchange', abrirLinkDeLaUrl)
    if (abrirLinkDeLaUrl()) return
    const saved = loadRoom()
    if (saved) entrar(saved, saved)
}
