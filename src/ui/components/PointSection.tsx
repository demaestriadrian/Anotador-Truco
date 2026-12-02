import { For } from 'solid-js'

interface PointSectionProps {
    team: 'A' | 'B'
}

const SLOT_ROTATIONS = [0, 90, 180, 270, 45]

const PointSection = (props: PointSectionProps) => {
    return (
        <section id={`section-${props.team}`}>
            <For each={[1, 2, 3]}>
                {(groupId) => (
                    <div class="containerMatchstick" id={`${props.team.toLowerCase()}${groupId}`}>
                        <For each={[0, 1, 2, 3, 4]}>
                            {(slotIndex) => {
                                const globalIndex = (groupId - 1) * 5 + slotIndex

                                return (
                                    <div
                                        class="matchstickPosition"
                                        data-team={props.team}
                                        data-slot={globalIndex}
                                        data-rotation={SLOT_ROTATIONS[slotIndex]}
                                    />
                                )
                            }}
                        </For>
                    </div>
                )}
            </For>
        </section>
    )
}

export default PointSection
