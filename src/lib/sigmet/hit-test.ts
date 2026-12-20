import type { SigmetGeometry, SigmetReport } from './types';

const BOUNDARY_EPSILON = 1e-9;

type RingPosition = 'inside' | 'boundary' | 'outside';

function unwrapRing(ring: number[][]): number[][] {
    const unwrapped: number[][] = [[ring[0][0], ring[0][1]]];
    let previousRawLongitude = ring[0][0];
    let previousLongitude = ring[0][0];

    for (let index = 1; index < ring.length; index += 1) {
        const rawLongitude = ring[index][0];
        let delta = rawLongitude - previousRawLongitude;
        if (delta > 180) {
            delta -= 360;
        } else if (delta < -180) {
            delta += 360;
        }
        previousLongitude += delta;
        previousRawLongitude = rawLongitude;
        unwrapped.push([previousLongitude, ring[index][1]]);
    }

    return unwrapped;
}

function alignLongitude(longitude: number, unwrapped: number[][]): number {
    const anchor = unwrapped[0][0];
    let aligned = longitude;
    while (aligned - anchor > 180) {
        aligned -= 360;
    }
    while (aligned - anchor < -180) {
        aligned += 360;
    }
    return aligned;
}

function onSegment(
    longitude: number,
    latitude: number,
    start: number[],
    end: number[],
): boolean {
    const cross =
        (longitude - start[0]) * (end[1] - start[1]) -
        (latitude - start[1]) * (end[0] - start[0]);
    return (
        Math.abs(cross) <= BOUNDARY_EPSILON &&
        longitude >= Math.min(start[0], end[0]) - BOUNDARY_EPSILON &&
        longitude <= Math.max(start[0], end[0]) + BOUNDARY_EPSILON &&
        latitude >= Math.min(start[1], end[1]) - BOUNDARY_EPSILON &&
        latitude <= Math.max(start[1], end[1]) + BOUNDARY_EPSILON
    );
}

function classifyRing(longitude: number, latitude: number, ring: number[][]): RingPosition {
    const unwrapped = unwrapRing(ring);
    const x = alignLongitude(longitude, unwrapped);
    let inside = false;

    for (
        let index = 0, previous = unwrapped.length - 1;
        index < unwrapped.length;
        previous = index++
    ) {
        const start = unwrapped[index];
        const end = unwrapped[previous];
        if (onSegment(x, latitude, start, end)) {
            return 'boundary';
        }
        const crossesLatitude = start[1] > latitude !== end[1] > latitude;
        if (
            crossesLatitude &&
            x <
                ((end[0] - start[0]) * (latitude - start[1])) / (end[1] - start[1]) +
                    start[0]
        ) {
            inside = !inside;
        }
    }

    return inside ? 'inside' : 'outside';
}

function polygonContainsPoint(longitude: number, latitude: number, polygon: number[][][]): boolean {
    const outer = classifyRing(longitude, latitude, polygon[0]);
    if (outer === 'outside') {
        return false;
    }
    if (outer === 'boundary') {
        return true;
    }

    for (let index = 1; index < polygon.length; index += 1) {
        const hole = classifyRing(longitude, latitude, polygon[index]);
        if (hole === 'inside') {
            return false;
        }
        if (hole === 'boundary') {
            return true;
        }
    }
    return true;
}

export function geometryContainsPoint(
    geometry: SigmetGeometry,
    latitude: number,
    longitude: number,
): boolean {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return false;
    }

    if (geometry.type === 'Polygon') {
        return polygonContainsPoint(longitude, latitude, geometry.coordinates);
    }
    return geometry.coordinates.some(polygon =>
        polygonContainsPoint(longitude, latitude, polygon),
    );
}

export function reportsAtPoint(
    reports: ReadonlyArray<SigmetReport>,
    latitude: number,
    longitude: number,
): SigmetReport[] {
    return reports.filter(report =>
        geometryContainsPoint(report.geometry, latitude, longitude),
    );
}

export function pickReportForClick(
    reports: ReadonlyArray<SigmetReport>,
    latitude: number,
    longitude: number,
    selectedId: string | null,
): string | null {
    const matches = reportsAtPoint(reports, latitude, longitude);
    if (matches.length === 0) {
        return null;
    }

    const selectedIndex = matches.findIndex(report => report.id === selectedId);
    const nextIndex =
        selectedIndex === -1
            ? matches.length - 1
            : (selectedIndex - 1 + matches.length) % matches.length;
    return matches[nextIndex].id;
}
