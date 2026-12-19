import type { MultiPolygonCoordinates, PolygonCoordinates, SigmetGeometry } from './types';

const MAX_POSITIONS = 100_000;
const CLOSE_EPSILON = 1e-9;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parsePosition(value: unknown): [number, number] | null {
    if (!Array.isArray(value) || value.length < 2) {
        return null;
    }

    const lon = value[0];
    const lat = value[1];
    if (
        typeof lon !== 'number' ||
        typeof lat !== 'number' ||
        !Number.isFinite(lon) ||
        !Number.isFinite(lat) ||
        lon < -180 ||
        lon > 180 ||
        lat < -90 ||
        lat > 90
    ) {
        return null;
    }

    return [lon, lat];
}

function ringArea(ring: number[][]): number {
    let area = 0;
    for (let index = 0; index < ring.length - 1; index += 1) {
        area += ring[index][0] * ring[index + 1][1] - ring[index + 1][0] * ring[index][1];
    }
    return Math.abs(area) / 2;
}

function parseRing(value: unknown, positionBudget: { used: number }): number[][] | null {
    if (!Array.isArray(value) || value.length < 4 || value.length > MAX_POSITIONS) {
        return null;
    }

    positionBudget.used += value.length;
    if (positionBudget.used > MAX_POSITIONS) {
        return null;
    }

    const ring: number[][] = [];
    for (const rawPosition of value) {
        const position = parsePosition(rawPosition);
        if (!position) {
            return null;
        }
        ring.push(position);
    }

    const first = ring[0];
    const last = ring[ring.length - 1];
    if (
        Math.abs(first[0] - last[0]) > CLOSE_EPSILON ||
        Math.abs(first[1] - last[1]) > CLOSE_EPSILON ||
        ringArea(ring) === 0
    ) {
        return null;
    }

    return ring;
}

function parsePolygon(value: unknown, positionBudget: { used: number }): number[][][] | null {
    if (!Array.isArray(value) || value.length === 0 || value.length > MAX_POSITIONS) {
        return null;
    }

    const rings: number[][][] = [];
    for (const rawRing of value) {
        const ring = parseRing(rawRing, positionBudget);
        if (!ring) {
            return null;
        }
        rings.push(ring);
    }
    return rings;
}

export function normalizeGeometry(value: unknown): SigmetGeometry | null {
    if (!isRecord(value) || typeof value.type !== 'string' || !('coordinates' in value)) {
        return null;
    }

    const positionBudget = { used: 0 };

    if (value.type === 'Polygon') {
        const coordinates = parsePolygon(value.coordinates, positionBudget) as PolygonCoordinates | null;
        return coordinates ? { type: 'Polygon', coordinates } : null;
    }

    if (value.type === 'MultiPolygon') {
        if (
            !Array.isArray(value.coordinates) ||
            value.coordinates.length === 0 ||
            value.coordinates.length > MAX_POSITIONS
        ) {
            return null;
        }

        const polygons: number[][][][] = [];
        for (const rawPolygon of value.coordinates) {
            const polygon = parsePolygon(rawPolygon, positionBudget);
            if (!polygon) {
                return null;
            }
            polygons.push(polygon);
        }
        return polygons.length
            ? { type: 'MultiPolygon', coordinates: polygons as MultiPolygonCoordinates }
            : null;
    }

    return null;
}
