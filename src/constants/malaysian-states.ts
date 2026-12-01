export const STATE_TYPES = ['state', 'federal-territory'] as const

export type StateType = (typeof STATE_TYPES)[number]

export const STATE_TYPE_LABELS: Record<StateType, string> = {
    state: 'States',
    'federal-territory': 'Federal Territories'
}

const DEFINITIONS = [
    { id: 'johor', name: 'Johor', type: 'state' },
    { id: 'kedah', name: 'Kedah', type: 'state' },
    { id: 'kelantan', name: 'Kelantan', type: 'state' },
    { id: 'melaka', name: 'Melaka', type: 'state' },
    { id: 'negeri-sembilan', name: 'Negeri Sembilan', type: 'state' },
    { id: 'pahang', name: 'Pahang', type: 'state' },
    { id: 'pulau-pinang', name: 'Pulau Pinang', type: 'state' },
    { id: 'perak', name: 'Perak', type: 'state' },
    { id: 'perlis', name: 'Perlis', type: 'state' },
    { id: 'sabah', name: 'Sabah', type: 'state' },
    { id: 'sarawak', name: 'Sarawak', type: 'state' },
    { id: 'selangor', name: 'Selangor', type: 'state' },
    { id: 'terengganu', name: 'Terengganu', type: 'state' },
    { id: 'kuala-lumpur', name: 'Kuala Lumpur', type: 'federal-territory' },
    { id: 'labuan', name: 'Labuan', type: 'federal-territory' },
    { id: 'putrajaya', name: 'Putrajaya', type: 'federal-territory' }
] as const satisfies readonly { id: string; name: string; type: StateType }[]

export type StateId = (typeof DEFINITIONS)[number]['id']

export interface MalaysianState {
    id: StateId
    name: string
    type: StateType
    flag: string
}

export const MALAYSIAN_STATES: readonly MalaysianState[] = DEFINITIONS.map((definition) => ({ ...definition, flag: `${definition.id}.webp` }))
