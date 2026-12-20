import type {
    HazardKey,
    MultiPolygonCoordinates,
    PolygonCoordinates,
    SigmetGeometry,
    SigmetReport,
} from './types';

export interface HazardPalette {
    fill: string;
    outline: string;
}

export interface SigmetPathStyle {
    color: string;
    weight: number;
    opacity: number;
    fillColor: string;
    fillOpacity: number;
}

export const HAZARD_PALETTES: Readonly<Record<HazardKey, HazardPalette>> = {
    thunderstorm: { fill: '#ff5a5f', outline: '#ffd1d2' },
    turbulence: { fill: '#ffb224', outline: '#ffe5ae' },
    icing: { fill: '#4db8ff', outline: '#c5ebff' },
    'volcanic-ash': { fill: '#d886ff', outline: '#f2cbff' },
    'mountain-wave': { fill: '#ffe261', outline: '#fff3b5' },
    'tropical-cyclone': { fill: '#ff85c1', outline: '#ffd0e9' },
    other: { fill: '#aab5c4', outline: '#e3e9f1' },
};

export function styleForReport(report: SigmetReport, selected: boolean): SigmetPathStyle {
    const palette = HAZARD_PALETTES[report.hazardKey];
    return selected
        ? {
              color: '#ffffff',
              weight: 4,
              opacity: 1,
              fillColor: palette.fill,
              fillOpacity: 0.44,
          }
        : {
              color: palette.outline,
              weight: 1.5,
              opacity: 0.95,
              fillColor: palette.fill,
              fillOpacity: 0.22,
          };
}

export interface SigmetFeature {
    type: 'Feature';
    id: string;
    properties: { sigmetId: string };
    geometry: SigmetGeometry;
}

export interface SigmetFeatureCollection {
    type: 'FeatureCollection';
    features: SigmetFeature[];
}

export function buildFeatureCollection(
    reports: ReadonlyArray<SigmetReport>,
): SigmetFeatureCollection {
    return {
        type: 'FeatureCollection',
        features: reports.map(report => ({
            type: 'Feature',
            id: report.id,
            properties: { sigmetId: report.id },
            geometry: report.geometry,
        })),
    };
}

export interface SigmetBounds {
    south: number;
    west: number;
    north: number;
    east: number;
}

function ringsForGeometry(geometry: SigmetGeometry): number[][][] {
    if (geometry.type === 'Polygon') {
        return geometry.coordinates as PolygonCoordinates;
    }
    return (geometry.coordinates as MultiPolygonCoordinates).flat();
}

export function boundsForGeometry(geometry: SigmetGeometry): SigmetBounds | null {
    let south = Number.POSITIVE_INFINITY;
    let west = Number.POSITIVE_INFINITY;
    let north = Number.NEGATIVE_INFINITY;
    let east = Number.NEGATIVE_INFINITY;

    for (const ring of ringsForGeometry(geometry)) {
        for (const [lon, lat] of ring) {
            west = Math.min(west, lon);
            east = Math.max(east, lon);
            south = Math.min(south, lat);
            north = Math.max(north, lat);
        }
    }

    return Number.isFinite(south) ? { south, west, north, east } : null;
}
