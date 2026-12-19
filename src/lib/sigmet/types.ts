export type SourceLayerId = 'international' | 'conus';

export type HazardKey =
    | 'thunderstorm'
    | 'turbulence'
    | 'icing'
    | 'volcanic-ash'
    | 'mountain-wave'
    | 'tropical-cyclone'
    | 'other';

export type PolygonCoordinates = number[][][];
export type MultiPolygonCoordinates = number[][][][];

export type SigmetGeometry =
    | { type: 'Polygon'; coordinates: PolygonCoordinates }
    | { type: 'MultiPolygon'; coordinates: MultiPolygonCoordinates };

export interface SigmetReport {
    id: string;
    layer: SourceLayerId;
    hazardKey: HazardKey;
    hazardLabel: string;
    hazardCode: string;
    firId: string | null;
    firName: string | null;
    issuer: string | null;
    seriesId: string | null;
    qualifier: string | null;
    validFrom: number;
    validTo: number;
    receivedAt: number | null;
    base: string | null;
    top: string | null;
    motionDirection: string | null;
    motionSpeed: string | null;
    motionChange: string | null;
    severity: string | null;
    raw: string;
    geometry: SigmetGeometry;
}

export interface NormalizationResult {
    reports: SigmetReport[];
    rejectedCount: number;
}
