import { HAZARD_DEFINITIONS } from './hazards';
import type { HazardKey, SigmetReport } from './types';

const MONTHS = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
] as const;

function twoDigits(value: number): string {
    return String(value).padStart(2, '0');
}

export function formatUtcTime(timestamp: number | null): string {
    if (timestamp === null) {
        return 'Not yet';
    }
    const date = new Date(timestamp);
    return `${twoDigits(date.getUTCHours())}:${twoDigits(date.getUTCMinutes())} UTC`;
}

export function formatUtc(timestamp: number | null): string {
    if (timestamp === null) {
        return 'Not yet';
    }
    const date = new Date(timestamp);
    return `${twoDigits(date.getUTCDate())} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}, ${formatUtcTime(timestamp)}`;
}

export function formatRemaining(validTo: number, now: number): string {
    const milliseconds = validTo - now;
    if (milliseconds <= 0) {
        return 'Expired';
    }
    if (milliseconds < 60_000) {
        return '<1 min left';
    }

    const minutes = Math.ceil(milliseconds / 60_000);
    if (minutes < 60) {
        return `${minutes} min left`;
    }

    const hours = Math.floor(minutes / 60);
    if (hours < 24) {
        const remainingMinutes = minutes % 60;
        return remainingMinutes
            ? `${hours} h ${remainingMinutes} min left`
            : `${hours} h left`;
    }

    const days = Math.floor(hours / 24);
    const remainingHours = hours % 24;
    return remainingHours ? `${days} d ${remainingHours} h left` : `${days} d left`;
}

export function countByHazard(
    reports: ReadonlyArray<SigmetReport>,
): Readonly<Record<HazardKey, number>> {
    const counts = Object.fromEntries(
        HAZARD_DEFINITIONS.map(definition => [definition.key, 0]),
    ) as Record<HazardKey, number>;
    for (const report of reports) {
        counts[report.hazardKey] += 1;
    }
    return counts;
}
