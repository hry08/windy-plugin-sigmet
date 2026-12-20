import type { HazardKey } from './types';

export interface HazardDefinition {
    key: HazardKey;
    label: string;
}

export const HAZARD_DEFINITIONS: ReadonlyArray<HazardDefinition> = [
    { key: 'thunderstorm', label: 'Thunderstorm' },
    { key: 'turbulence', label: 'Turbulence' },
    { key: 'icing', label: 'Icing' },
    { key: 'volcanic-ash', label: 'Volcanic ash' },
    { key: 'mountain-wave', label: 'Mountain wave' },
    { key: 'tropical-cyclone', label: 'Tropical cyclone' },
    { key: 'other', label: 'Other' },
];

const HAZARD_ALIASES: Readonly<Record<string, HazardKey>> = {
    TS: 'thunderstorm',
    TSGR: 'thunderstorm',
    CONV: 'thunderstorm',
    CONVECTIVE: 'thunderstorm',
    TURB: 'turbulence',
    TURBULENCE: 'turbulence',
    ICE: 'icing',
    ICING: 'icing',
    VA: 'volcanic-ash',
    'VOLCANIC ASH': 'volcanic-ash',
    MTW: 'mountain-wave',
    'MOUNTAIN WAVE': 'mountain-wave',
    TC: 'tropical-cyclone',
    'TROPICAL CYCLONE': 'tropical-cyclone',
    HURRICANE: 'tropical-cyclone',
    TYPHOON: 'tropical-cyclone',
    DS: 'other',
    SS: 'other',
    'DUST STORM': 'other',
    'SAND STORM': 'other',
    SANDSTORM: 'other',
    'RDOACT CLD': 'other',
    'RADIOACTIVE CLOUD': 'other',
};

export function normalizeHazard(value: unknown): {
    key: HazardKey;
    label: string;
    code: string;
} {
    const code =
        typeof value === 'string'
            ? value.trim().replace(/\s+/g, ' ').toUpperCase()
            : '';
    const key = HAZARD_ALIASES[code] ?? 'other';
    const label = HAZARD_DEFINITIONS.find(item => item.key === key)!.label;

    return { key, label, code: code || 'UNKNOWN' };
}
