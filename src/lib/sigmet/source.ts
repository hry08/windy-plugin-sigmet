import { SigmetError } from './errors';
import { normalizeFeatureCollection } from './normalize';
import type { NormalizationResult, SigmetReport, SourceLayerId } from './types';

export const NOAA_SERVICE_URL =
    'https://mapservices.weather.noaa.gov/vector/rest/services/aviation/awc_aviation_weather/MapServer';
export const PAGE_SIZE = 2_000;
export const MAX_PAGES = 20;

interface LayerDefinition {
    id: number;
    name: string;
    fields: ReadonlyArray<string>;
}

export const SOURCE_LAYERS: Readonly<Record<SourceLayerId, LayerDefinition>> = {
    conus: {
        id: 111,
        name: 'CONUS SIGMET',
        fields: [
            'objectid',
            'raw_text',
            'valid_time_from',
            'valid_time_to',
            'min_ft_msl',
            'max_ft_msl',
            'movement_dir_degrees',
            'movement_speed_kt',
            'hazard',
            'severity',
            'airsigmet_type',
            'idp_ingestdate',
        ],
    },
    international: {
        id: 112,
        name: 'International SIGMET',
        fields: [
            'objectid',
            'icaoid',
            'firid',
            'firname',
            'seriesid',
            'hazard',
            'qualifier',
            'validtimef',
            'validtimet',
            'base',
            'top',
            'dir',
            'spd',
            'chng',
            'rawsigmet',
            'idp_ingestdate',
        ],
    },
};

export type FetchLike = (
    input: string | URL | Request,
    init?: RequestInit,
) => Promise<Response>;

export interface SigmetLoadResult extends NormalizationResult {
    layerCounts: Record<SourceLayerId, number>;
}

export function buildCountUrl(layer: SourceLayerId, serviceUrl = NOAA_SERVICE_URL): string {
    const url = new URL(`${serviceUrl}/${SOURCE_LAYERS[layer].id}/query`);
    url.search = new URLSearchParams({
        where: '1=1',
        returnCountOnly: 'true',
        f: 'json',
    }).toString();
    return url.toString();
}

export function buildPageUrl(
    layer: SourceLayerId,
    offset: number,
    serviceUrl = NOAA_SERVICE_URL,
): string {
    const definition = SOURCE_LAYERS[layer];
    const url = new URL(`${serviceUrl}/${definition.id}/query`);
    url.search = new URLSearchParams({
        where: '1=1',
        outFields: definition.fields.join(','),
        returnGeometry: 'true',
        outSR: '4326',
        f: 'geojson',
        orderByFields: 'objectid ASC',
        resultOffset: String(offset),
        resultRecordCount: String(PAGE_SIZE),
    }).toString();
    return url.toString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function retryAfterMilliseconds(value: string | null): number | undefined {
    if (!value) {
        return undefined;
    }

    if (/^\d+$/.test(value.trim())) {
        return Number(value) * 1_000;
    }

    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? Math.max(0, timestamp - Date.now()) : undefined;
}

async function requestJson(
    fetchImpl: FetchLike,
    url: string,
    signal: AbortSignal | undefined,
): Promise<unknown> {
    let response: Response;
    try {
        response = await fetchImpl(url, {
            signal,
            headers: { Accept: 'application/json' },
            credentials: 'omit',
        });
    } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
            throw error;
        }
        if (error instanceof DOMException && error.name === 'TimeoutError') {
            throw new SigmetError('timeout', 'The NOAA SIGMET service timed out.');
        }
        throw new SigmetError('network', 'The NOAA SIGMET service could not be reached.');
    }

    if (!response.ok) {
        const isRateLimit = response.status === 429;
        throw new SigmetError(
            isRateLimit ? 'rate-limit' : 'http',
            isRateLimit
                ? 'The NOAA SIGMET service is limiting requests.'
                : `The NOAA SIGMET service returned HTTP ${response.status}.`,
            {
                status: response.status,
                retryAfterMs: retryAfterMilliseconds(response.headers.get('Retry-After')),
            },
        );
    }

    let payload: unknown;
    try {
        payload = await response.json();
    } catch {
        throw new SigmetError('format', 'The NOAA SIGMET service returned unreadable JSON.');
    }

    if (isRecord(payload) && 'error' in payload) {
        throw new SigmetError('format', 'The NOAA SIGMET service rejected the map query.');
    }
    return payload;
}

async function countFeatures(
    layer: SourceLayerId,
    fetchImpl: FetchLike,
    signal?: AbortSignal,
): Promise<number> {
    const payload = await requestJson(fetchImpl, buildCountUrl(layer), signal);
    if (
        !isRecord(payload) ||
        typeof payload.count !== 'number' ||
        !Number.isInteger(payload.count) ||
        payload.count < 0
    ) {
        throw new SigmetError('format', 'The NOAA SIGMET layer returned an invalid record count.');
    }
    if (payload.count > PAGE_SIZE * MAX_PAGES) {
        throw new SigmetError('incomplete', 'The NOAA SIGMET layer exceeds the supported record limit.');
    }
    return payload.count;
}

export async function fetchLayerReports(
    layer: SourceLayerId,
    fetchImpl: FetchLike = fetch,
    signal?: AbortSignal,
): Promise<NormalizationResult> {
    const expectedCount = await countFeatures(layer, fetchImpl, signal);
    const features: unknown[] = [];
    let offset = 0;
    let pages = 0;
    let lastPageWasFull = false;
    let exceededTransferLimit = false;

    while (offset < expectedCount || lastPageWasFull || exceededTransferLimit) {
        if (pages >= MAX_PAGES) {
            throw new SigmetError('incomplete', 'The NOAA SIGMET layer did not finish paging.');
        }

        const payload = await requestJson(fetchImpl, buildPageUrl(layer, offset), signal);
        if (!isRecord(payload) || payload.type !== 'FeatureCollection' || !Array.isArray(payload.features)) {
            throw new SigmetError('format', 'The NOAA SIGMET layer did not return GeoJSON features.');
        }
        if (payload.features.length === 0) {
            if (offset < expectedCount) {
                throw new SigmetError(
                    'incomplete',
                    'The NOAA SIGMET layer changed while it was being loaded.',
                );
            }
            break;
        }
        if (payload.features.length > PAGE_SIZE) {
            throw new SigmetError('incomplete', 'The NOAA SIGMET layer returned an oversized page.');
        }

        features.push(...payload.features);
        offset += payload.features.length;
        pages += 1;
        lastPageWasFull = payload.features.length === PAGE_SIZE;
        exceededTransferLimit = payload.exceededTransferLimit === true;
    }

    if (offset < expectedCount) {
        throw new SigmetError('incomplete', 'The NOAA SIGMET layer returned fewer records than expected.');
    }

    return normalizeFeatureCollection({ type: 'FeatureCollection', features }, layer);
}

export async function loadSigmetSnapshot(
    fetchImpl: FetchLike = fetch,
    signal?: AbortSignal,
): Promise<SigmetLoadResult> {
    const [international, conus] = await Promise.all([
        fetchLayerReports('international', fetchImpl, signal),
        fetchLayerReports('conus', fetchImpl, signal),
    ]);

    const reports: SigmetReport[] = [...international.reports, ...conus.reports];
    return {
        reports,
        rejectedCount: international.rejectedCount + conus.rejectedCount,
        layerCounts: {
            international: international.reports.length,
            conus: conus.reports.length,
        },
    };
}
