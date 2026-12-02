import { createEffect, on, onMount, onCleanup } from 'solid-js'
import { presentationState, consumeInstantSnap, withPreferredMatchstick, type MatchStickData } from '@/ui/store/presentationStore'
import { registerMatchstick, unregisterMatchstick } from '@/ui/store/matchstickRegistry'
import { sumarPunto, restarPunto, gameState } from '@/infrastructure/adapters/solidGameController'
import { puedeMover, zoneToTeam } from '@/ui/store/scoreboardActions'
import { playSound } from '@/ui/audio/soundPlayer'
import type { MatchstickAnimationControls, AnimationTarget } from './createMatchstickAnimation'
import { ANIMATION_DURATION } from '@/ui/constants'

type DraggableParam = Parameters<MatchstickAnimationControls['hitTest']>[0]

interface StorageOrigin {
    x: number
    y: number
}

/**
 * Calcula la posición de un slot relativa al contenedor del storage.
 */
const getSlotPosition = (
    zone: 'A' | 'B',
    slotIndex: number,
    size: { width: number; height: number },
    storage: HTMLElement
): AnimationTarget | null => {
    const slot = document.querySelector(
        `.matchstickPosition[data-team="${zone}"][data-slot="${slotIndex}"]`
    ) as HTMLElement | null
    if (!slot) return null

    const slotRect = slot.getBoundingClientRect()
    const storageRect = storage.getBoundingClientRect()

    const slotCenterX = slotRect.left + slotRect.width / 2
    const slotCenterY = slotRect.top + slotRect.height / 2
    const rotation = parseFloat(slot.dataset.rotation || '0')

    return {
        x: slotCenterX - size.width / 2 - storageRect.left,
        y: slotCenterY - size.height / 2 - storageRect.top,
        width: size.width,
        height: size.height,
        rotation,
    }
}

/**
 * Inicializa la lógica de un fósforo: drag & drop y posicionamiento reactivo.
 *
 * El fósforo SIEMPRE permanece como hijo del storage en el DOM.
 * Se posiciona visualmente sobre los slots usando GSAP transforms.
 * Los puntos se despachan al core via sumarPunto/restarPunto; quién queda en qué slot lo decide
 * `createBoardSync` a partir del puntaje.
 */
export const createMatchstickLogic = (
    getElement: () => HTMLElement | undefined,
    getData: () => MatchStickData | undefined,
    animation: MatchstickAnimationControls,
    randomPos: StorageOrigin
) => {
    let initialized = false
    // true mientras sigue al dedo en un arrastre asistido (el directo lo informa su Draggable).
    let assisted = false

    const getStorage = (): HTMLElement | null =>
        document.getElementById('matchstick-storage')

    const calculateOrigin = (
        size: { width: number; height: number },
        storage: HTMLElement
    ): AnimationTarget => {
        const storageRect = storage.getBoundingClientRect()
        const data = getData()

        // La posición se reparte sobre TODO el rect del depósito: que los fósforos desborden sus
        // bordes es intencional (efecto de montón desparramado).
        return {
            x: randomPos.x * storageRect.width,
            y: randomPos.y * storageRect.height,
            width: size.width,
            height: size.height,
            rotation: data?.variationRotation ?? 0,
        }
    }

    /** Dónde va el fósforo ahora, medido sobre el layout actual. */
    const currentTarget = (): AnimationTarget | null => {
        const data = getData()
        const size = presentationState.matchstickSize
        const storage = getStorage()
        if (!data || !size || !storage) return null

        if (data.zone === 'storage') return calculateOrigin(size, storage)
        return data.slotIndex === null ? null : getSlotPosition(data.zone, data.slotIndex, size, storage)
    }

    // ─── Drag & Drop ───

    const resolveTargetZone = (draggable: DraggableParam): 'A' | 'B' | null => {
        if (animation.hitTest(draggable, '#section-A', '50%')) return 'A'
        if (animation.hitTest(draggable, '#section-B', '50%')) return 'B'
        return null
    }

    const snapBackToCurrent = () => {
        const target = currentTarget()
        if (target) animation.animateSnapBack(target)
    }

    // Confirma el destino del fósforo. Compartido por el Draggable de GSAP (drag directo) y por
    // el arrastre asistido (que resuelve la zona destino por coordenadas).
    //
    // Solo despacha comandos: los fósforos los acomoda `createBoardSync` según el puntaje,
    // prefiriendo este. Si al final no cambió de lugar, rebota adonde estaba.
    const commitDrop = (targetZone: 'A' | 'B' | null) => {
        const data = getData()
        if (!data) return
        const { id, zone: currentZone, slotIndex: currentSlot } = data

        // Sin permiso en el origen o en el destino (partida compartida, o se cortó la conexión en
        // pleno arrastre): no se anota a medias, vuelve a su lugar.
        if (!puedeMover(currentZone) || (targetZone && !puedeMover(targetZone))) {
            snapBackToCurrent()
            return
        }

        if (gameState.finished) {
            // El resultado ya está decidido: soltar sobre una zona solo re-dispara el aviso de
            // victoria (el core bloquea el punto).
            if (targetZone) sumarPunto(zoneToTeam(targetZone))
        } else if (targetZone !== currentZone && (targetZone || currentZone !== 'storage')) {
            withPreferredMatchstick(id, () => {
                // De un equipo a otro se suma primero: el fósforo sale de la zona origen al entrar
                // en la destino, y el −1 ya la encuentra con la cantidad correcta.
                if (targetZone) sumarPunto(zoneToTeam(targetZone))
                if (currentZone !== 'storage') restarPunto(zoneToTeam(currentZone))
            })
            // Si este punto ganó, el evento MATCH_VICTORY ya disparó 'winner' (dispatch síncrono).
            if (!gameState.finished) {
                playSound(!targetZone ? 'remove' : currentZone === 'storage' ? 'add' : 'transfer')
            }
        }

        const after = getData()
        if (after?.zone === currentZone && after.slotIndex === currentSlot) snapBackToCurrent()
    }

    const handleRelease = (draggable: DraggableParam) => commitDrop(resolveTargetZone(draggable))

    // ─── Arrastre asistido ───

    // Posiciona el fósforo centrado bajo el puntero (coords de pantalla → relativas al storage).
    const moveToPointer = (clientX: number, clientY: number) => {
        const storage = getStorage()
        const size = presentationState.matchstickSize
        if (!storage || !size) return

        const rect = storage.getBoundingClientRect()
        animation.setPosition({
            x: clientX - rect.left - size.width / 2,
            y: clientY - rect.top - size.height / 2,
            width: size.width,
            height: size.height,
            rotation: getData()?.variationRotation ?? 0,
        })
    }

    // ─── Permiso para arrastrar ───

    const canDrag = () => puedeMover(getData()?.zone ?? 'storage')

    const enableDraggable = () => {
        if (canDrag()) animation.enableDraggable()
    }

    createEffect(on(canDrag, (allowed) => {
        if (!initialized) return
        if (allowed) {
            animation.enableDraggable()
        } else {
            // Si justo se lo estaba arrastrando, deshabilitarlo lo dejaría suelto donde quedó.
            animation.disableDraggable()
            snapBackToCurrent()
        }
    }, { defer: true }))

    // ─── Ciclo de vida ───

    onMount(() => {
        const el = getElement()
        if (!el) return

        // Con una partida restaurada puede arrancar directamente en un slot.
        const target = currentTarget()
        if (target) animation.setPosition(target)

        animation.initDraggable(handleRelease)
        initialized = true
        if (!canDrag()) animation.disableDraggable()

        // Registrar el handle para que el arrastre asistido pueda enganchar este fósforo.
        const data = getData()
        if (data) {
            consumeInstantSnap(data.id)
            registerMatchstick(data.id, {
                // El Draggable propio no se toca: el pointerdown no cayó sobre el fósforo.
                beginAssisted: (x, y) => {
                    assisted = true
                    moveToPointer(x, y)
                },
                moveTo: (x, y) => moveToPointer(x, y),
                drop: (zone) => {
                    assisted = false
                    commitDrop(zone)
                },
            })
        }
    })

    // Posicionamiento reactivo: anima cuando zone/slotIndex cambian
    createEffect(on(
        () => ({ zone: getData()?.zone, slotIndex: getData()?.slotIndex }),
        ({ zone }) => {
            if (!initialized) return

            const data = getData()
            const target = currentTarget()
            if (!data || !target) return

            animation.disableDraggable()
            if (consumeInstantSnap(data.id)) {
                animation.setPosition(target)
                enableDraggable()
            } else {
                animation.animateToPosition(
                    target,
                    zone === 'storage' ? ANIMATION_DURATION.RETURN_TO_STORAGE : ANIMATION_DURATION.MOVE_TO_SLOT,
                    () => enableDraggable()
                )
            }
        },
        { defer: true }
    ))

    // Cambio de layout (tamaño de ventana, giro, barras del navegador): se reubica sin animar, para
    // acompañar al CSS en el mismo frame. Si está en la mano no se toca: al soltarlo se recalcula.
    createEffect(on(
        () => presentationState.layoutVersion,
        () => {
            if (!initialized || assisted || animation.isHeld()) return

            const target = currentTarget()
            if (!target) return
            animation.setPosition(target)
            // setPosition corta la animación en curso, que era la que lo volvía a habilitar.
            enableDraggable()
        },
        { defer: true }
    ))

    onCleanup(() => {
        const data = getData()
        if (data) unregisterMatchstick(data.id)
        animation.destroyDraggable()
    })
}
