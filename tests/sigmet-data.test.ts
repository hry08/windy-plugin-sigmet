import { describe, expect, it } from 'vitest';

import { normalizeGeometry } from '../src/lib/sigmet/geometry';
import { HAZARD_DEFINITIONS, normalizeHazard } from '../src/lib/sigmet/hazards';
import { normalizeFeatureCollection } from '../src/lib/sigmet/normalize';
import {
    buildPageUrl,
    fetchLayerReports,
    loadSigmetSnapshot,
    NOAA_SERVICE_URL,
    PAGE_SIZE,
    type FetchLike,
} from '../src/lib/sigmet/source';
import { isActiveAt, parseEpochMilliseconds, parseInternationalTime } from '../src/lib/sigmet/time';
import { conusFeature, internationalFeature, makeInternationalFeature } from './fixtures/noaa';

function jsonResponse(payload: unknown, init: ResponseInit = {}) {
    return new Response(JSON.stringify(payload), {
        ...init,
        headers: { 'Content-Type': 'application/json', ...init.headers },
    });
}

describe('source time parsing', () => {
    it('parses the NOAA international timestamp in its explicit UTC offset', () => {
        expect(parseInternationalTime('2026/12/19 07:50:00+00')).toBe(
            Date.UTC(2026, 11, 19, 7, 50),
        );
        expect(parseInternationalTime('2026/12/19 07:50:00+02:30')).toBe(
            Date.UTC(2026, 11, 19, 5, 20),
        );
    });

    it('rejects impossible and timezone-less timestamps', () => {
        expect(parseInternationalTime('2026/02/30 07:50:00+00')).toBeNull();
        expect(parseInternationalTime('2026/12/19 07:50:00')).toBeNull();
        expect(parseInternationalTime('2026/12/19 25:50:00+00')).toBeNull();
        expect(parseInternationalTime('not a time')).toBeNull();
    });

    it('parses epoch milliseconds and uses a half-open validity interval', () => {
        expect(parseEpochMilliseconds(1_797_676_320_000)).toBe(1_797_676_320_000);
        expect(parseEpochMilliseconds(Number.NaN)).toBeNull();
        const report = { validFrom: 100, validTo: 200 };
        expect(isActiveAt(report, 99)).toBe(false);
        expect(isActiveAt(report, 100)).toBe(true);
        expect(isActiveAt(report, 199)).toBe(true);
        expect(isActiveAt(report, 200)).toBe(false);
    });
});

describe('hazard and geometry normalization', () => {
    it('classifies documented codes and aliases without discarding unknown codes', () => {
        expect(normalizeHazard(' tsgr ')).toMatchObject({
            key: 'thunderstorm',
            label: 'Thunderstorm',
            code: 'TSGR',
        });
        expect(normalizeHazard('Volcanic Ash').key).toBe('volcanic-ash');
        expect(normalizeHazard('RDOACT CLD')).toMatchObject({
            key: 'other',
            label: 'Other',
            code: 'RDOACT CLD',
        });
        expect(normalizeHazard(' XYZZY ')).toMatchObject({ key: 'other', code: 'XYZZY' });
        expect(normalizeHazard(undefined)).toMatchObject({ key: 'other', code: 'UNKNOWN' });
        expect(HAZARD_DEFINITIONS.map(item => item.key)).toContain('other');
    });

    it('preserves polygon holes and valid multi-part geometry', () => {
        const exterior = [
            [0, 0],
            [10, 0],
            [10, 10],
            [0, 10],
            [0, 0],
        ];
        const hole = [
            [2, 2],
            [2, 4],
            [4, 4],
            [4, 2],
            [2, 2],
        ];
        expect(normalizeGeometry({ type: 'Polygon', coordinates: [exterior, hole] })).toEqual({
            type: 'Polygon',
            coordinates: [exterior, hole],
        });
        expect(
            normalizeGeometry({
                type: 'MultiPolygon',
                coordinates: [[exterior], [[[20, 20], [21, 20], [21, 21], [20, 20]]]],
            })?.type,
        ).toBe('MultiPolygon');
    });

    it.each([
        ['non-finite coordinate', { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, Number.NaN], [0, 0]]] }],
        ['out-of-range longitude', { type: 'Polygon', coordinates: [[[181, 0], [1, 0], [1, 1], [181, 0]]] }],
        ['unclosed ring', { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1]]] }],
        ['zero-area ring', { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [2, 0], [0, 0]]] }],
        ['unsupported point geometry', { type: 'Point', coordinates: [0, 0] }],
    ])('rejects %s', (_name, geometry) => {
        expect(normalizeGeometry(geometry)).toBeNull();
    });
});

describe('NOAA feature normalization', () => {
    it('adapts an International SIGMET and ignores transient source ordering fields', () => {
        const initial = normalizeFeatureCollection(
            { type: 'FeatureCollection', features: [internationalFeature] },
            'international',
        );
        expect(initial.rejectedCount).toBe(0);
        expect(initial.reports[0]).toMatchObject({
            layer: 'international',
            hazardKey: 'volcanic-ash',
            hazardCode: 'VA',
            firId: 'SEFG',
            firName: 'SEFG GUAYAQUIL',
            issuer: 'SEQU',
            seriesId: 'A2',
            validFrom: Date.UTC(2026, 11, 19, 7, 50),
            validTo: Date.UTC(2026, 11, 19, 13, 50),
            base: '0',
            top: '14000',
            motionDirection: 'NW',
            motionSpeed: '5',
            motionChange: null,
        });

        const reordered = normalizeFeatureCollection(
            {
                type: 'FeatureCollection',
                features: [
                    {
                        ...internationalFeature,
                        id: 999,
                        properties: { ...internationalFeature.properties, objectid: 999 },
                    },
                ],
            },
            'international',
        );
        expect(reordered.reports[0].id).toBe(initial.reports[0].id);
    });

    it('adapts CONUS fields and preserves units supplied by the source', () => {
        const result = normalizeFeatureCollection(
            { type: 'FeatureCollection', features: [conusFeature] },
            'conus',
        );
        expect(result.rejectedCount).toBe(0);
        expect(result.reports[0]).toMatchObject({
            layer: 'conus',
            hazardKey: 'turbulence',
            firName: 'CONUS',
            base: '35000 ft MSL',
            top: '43000 ft MSL',
            motionDirection: null,
            motionSpeed: null,
            severity: 'SEV',
        });
    });

    it('rejects bad records without discarding valid neighbors and removes exact duplicates', () => {
        const badTime = {
            ...internationalFeature,
            properties: { ...internationalFeature.properties, validtimef: '2026/02/30 07:50:00+00' },
        };
        const missingRaw = {
            ...conusFeature,
            properties: { ...conusFeature.properties, raw_text: ' ' },
        };
        const international = normalizeFeatureCollection(
            {
                type: 'FeatureCollection',
                features: [badTime, internationalFeature, internationalFeature],
            },
            'international',
        );
        expect(international.reports).toHaveLength(1);
        expect(international.rejectedCount).toBe(1);

        const conus = normalizeFeatureCollection(
            { type: 'FeatureCollection', features: [missingRaw, conusFeature] },
            'conus',
        );
        expect(conus.reports).toHaveLength(1);
        expect(conus.rejectedCount).toBe(1);
    });

    it('rejects a payload that is not a FeatureCollection', () => {
        expect(() => normalizeFeatureCollection({ type: 'Feature' }, 'conus')).toThrowError(
            /FeatureCollection/,
        );
    });
});

describe('NOAA loading and pagination', () => {
    it('builds fixed HTTPS queries for both official layers without credentials', () => {
        expect(NOAA_SERVICE_URL).toMatch(/^https:\/\/mapservices\.weather\.noaa\.gov\//);
        for (const [layer, id] of [
            ['international', '112'],
            ['conus', '111'],
        ] as const) {
            const url = new URL(buildPageUrl(layer, 0));
            expect(url.pathname).toContain(`/MapServer/${id}/query`);
            expect(url.searchParams.get('f')).toBe('geojson');
            expect(url.searchParams.get('outSR')).toBe('4326');
            expect(url.searchParams.get('returnGeometry')).toBe('true');
            expect(url.searchParams.get('outFields')).not.toBe('*');
        }
    });

    it('reads every page when a layer exceeds the service page size', async () => {
        const featureCount = PAGE_SIZE + 1;
        const fetchImpl: FetchLike = async input => {
            const url = new URL(String(input));
            if (url.searchParams.get('returnCountOnly') === 'true') {
                return jsonResponse({ count: featureCount });
            }
            const offset = Number(url.searchParams.get('resultOffset'));
            const page = Array.from(
                { length: Math.min(PAGE_SIZE, featureCount - offset) },
                (_, index) => makeInternationalFeature(offset + index),
            );
            return jsonResponse({ type: 'FeatureCollection', features: page });
        };

        const result = await fetchLayerReports('international', fetchImpl);
        expect(result.reports).toHaveLength(featureCount);
    });

    it('rejects a short page instead of returning a silently incomplete layer', async () => {
        const fetchImpl: FetchLike = async input => {
            const url = new URL(String(input));
            if (url.searchParams.get('returnCountOnly') === 'true') {
                return jsonResponse({ count: 2 });
            }
            return jsonResponse({
                type: 'FeatureCollection',
                features: url.searchParams.get('resultOffset') === '0' ? [conusFeature] : [],
            });
        };
        await expect(fetchLayerReports('conus', fetchImpl)).rejects.toMatchObject({
            code: 'incomplete',
        });
    });

    it('reports an HTTP rate limit with its retry hint', async () => {
        const fetchImpl: FetchLike = async () =>
            jsonResponse({ message: 'slow down' }, { status: 429, headers: { 'Retry-After': '7' } });
        await expect(fetchLayerReports('conus', fetchImpl)).rejects.toMatchObject({
            code: 'rate-limit',
            status: 429,
            retryAfterMs: 7_000,
        });
    });

    it('requires both layers to succeed before producing a snapshot', async () => {
        const fetchImpl: FetchLike = async input => {
            const url = new URL(String(input));
            if (url.pathname.includes('/112/')) {
                if (url.searchParams.get('returnCountOnly') === 'true') {
                    return jsonResponse({ count: 1 });
                }
                return jsonResponse({ type: 'FeatureCollection', features: [internationalFeature] });
            }
            return jsonResponse({ message: 'upstream failure' }, { status: 503 });
        };
        await expect(loadSigmetSnapshot(fetchImpl)).rejects.toMatchObject({ code: 'http', status: 503 });
    });
});
