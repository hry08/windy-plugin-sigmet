import type { SigmetReport } from './types';

const INTERNATIONAL_TIME =
    /^(\d{4})\/(\d{2})\/(\d{2})[ T](\d{2}):(\d{2}):(\d{2})([+-])(\d{2})(?::?(\d{2}))?$/;

export function parseInternationalTime(value: unknown): number | null {
    if (typeof value !== 'string') {
        return null;
    }

    const match = INTERNATIONAL_TIME.exec(value.trim());
    if (!match) {
        return null;
    }

    const [, year, month, day, hour, minute, second, sign, offsetHour, offsetMinute = '00'] =
        match;
    const yearNumber = Number(year);
    const monthNumber = Number(month);
    const dayNumber = Number(day);
    const hourNumber = Number(hour);
    const minuteNumber = Number(minute);
    const secondNumber = Number(second);
    const offsetHours = Number(offsetHour);
    const offsetMinutes = Number(offsetMinute);

    if (
        offsetHours > 23 ||
        offsetMinutes > 59 ||
        hourNumber > 23 ||
        minuteNumber > 59 ||
        secondNumber > 59
    ) {
        return null;
    }

    const date = new Date(0);
    date.setUTCFullYear(yearNumber, monthNumber - 1, dayNumber);
    date.setUTCHours(hourNumber, minuteNumber, secondNumber, 0);

    if (
        date.getUTCFullYear() !== yearNumber ||
        date.getUTCMonth() !== monthNumber - 1 ||
        date.getUTCDate() !== dayNumber ||
        date.getUTCHours() !== hourNumber ||
        date.getUTCMinutes() !== minuteNumber ||
        date.getUTCSeconds() !== secondNumber
    ) {
        return null;
    }

    const direction = sign === '+' ? 1 : -1;
    return date.getTime() - direction * (offsetHours * 60 + offsetMinutes) * 60_000;
}

export function parseEpochMilliseconds(value: unknown): number | null {
    if (typeof value === 'number') {
        return Number.isFinite(value) && value >= 0 ? value : null;
    }

    if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
        const parsed = Number(value);
        return Number.isSafeInteger(parsed) ? parsed : null;
    }

    return null;
}

export function isActiveAt(report: Pick<SigmetReport, 'validFrom' | 'validTo'>, now: number) {
    return report.validFrom <= now && now < report.validTo;
}
