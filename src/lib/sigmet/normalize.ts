import { SigmetError } from './errors';
import { normalizeGeometry } from './geometry';
import { normalizeHazard } from './hazards';
import { parseEpochMilliseconds, parseInternationalTime } from './time';
import type { NormalizationResult, SigmetReport, SourceLayerId } from './types';

type Properties = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
    if (typeof value !== 'string') {
        return null;
    }
    const trimmed = value.trim();
    return trimmed || null;
}

function withUnit(value: unknown, unit: string): string | null {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return null;
    }
    return `${value} ${unit}`;
}

function hashFingerprint(value: string): string {
    let hash = 0xcbf29ce484222325n;
    for (let index = 0; index < value.length; index += 1) {
        hash ^= BigInt(value.charCodeAt(index));
        hash = BigInt.asUintN(64, hash * 0x100000001b3n);
    }
    return hash.toString(16).padStart(16, '0');
}

function normalizeInternational(
    properties: Properties,
    geometry: SigmetReport['geometry'],
): SigmetReport | null {
    const raw = text(properties.rawsigmet);
    const validFrom = parseInternationalTime(properties.validtimef);
    const validTo = parseInternationalTime(properties.validtimet);
    if (!raw || validFrom === null || validTo === null || validFrom >= validTo) {
        return null;
    }

    const hazard = normalizeHazard(properties.hazard);
    const firId = text(properties.firid);

    return {
        id: `international:${hashFingerprint(raw)}`,
        layer: 'international',
        hazardKey: hazard.key,
        hazardLabel: hazard.label,
        hazardCode: hazard.code,
        firId,
        firName: text(properties.firname) ?? firId,
        issuer: text(properties.icaoid),
        seriesId: text(properties.seriesid),
        qualifier: text(properties.qualifier),
        validFrom,
        validTo,
        receivedAt: parseEpochMilliseconds(properties.idp_ingestdate),
        base: text(properties.base),
        top: text(properties.top),
        motionDirection: text(properties.dir),
        motionSpeed: text(properties.spd),
        motionChange: text(properties.chng),
        severity: null,
        raw,
        geometry,
    };
}

function normalizeConus(
    properties: Properties,
    geometry: SigmetReport['geometry'],
): SigmetReport | null {
    const raw = text(properties.raw_text);
    const validFrom = parseEpochMilliseconds(properties.valid_time_from);
    const validTo = parseEpochMilliseconds(properties.valid_time_to);
    if (!raw || validFrom === null || validTo === null || validFrom >= validTo) {
        return null;
    }

    const hazard = normalizeHazard(properties.hazard);

    return {
        id: `conus:${hashFingerprint(raw)}`,
        layer: 'conus',
        hazardKey: hazard.key,
        hazardLabel: hazard.label,
        hazardCode: hazard.code,
        firId: null,
        firName: 'CONUS',
        issuer: null,
        seriesId: null,
        qualifier: null,
        validFrom,
        validTo,
        receivedAt: parseEpochMilliseconds(properties.idp_ingestdate),
        base: withUnit(properties.min_ft_msl, 'ft MSL'),
        top: withUnit(properties.max_ft_msl, 'ft MSL'),
        motionDirection: withUnit(properties.movement_dir_degrees, '°'),
        motionSpeed: withUnit(properties.movement_speed_kt, 'kt'),
        motionChange: null,
        severity: text(properties.severity),
        raw,
        geometry,
    };
}

function normalizeFeature(feature: unknown, layer: SourceLayerId): SigmetReport | null {
    if (!isRecord(feature) || feature.type !== 'Feature' || !isRecord(feature.properties)) {
        return null;
    }

    const geometry = normalizeGeometry(feature.geometry);
    if (!geometry) {
        return null;
    }

    return layer === 'international'
        ? normalizeInternational(feature.properties, geometry)
        : normalizeConus(feature.properties, geometry);
}

export function normalizeFeatureCollection(
    collection: unknown,
    layer: SourceLayerId,
): NormalizationResult {
    if (
        !isRecord(collection) ||
        collection.type !== 'FeatureCollection' ||
        !Array.isArray(collection.features)
    ) {
        throw new SigmetError('format', 'The source did not return a GeoJSON FeatureCollection.');
    }

    const reports: SigmetReport[] = [];
    const seen = new Set<string>();
    let rejectedCount = 0;

    for (const feature of collection.features) {
        const report = normalizeFeature(feature, layer);
        if (!report) {
            rejectedCount += 1;
            continue;
        }
        if (!seen.has(report.id)) {
            seen.add(report.id);
            reports.push(report);
        }
    }

    return { reports, rejectedCount };
}
