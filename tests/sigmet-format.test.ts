import { describe, expect, it } from 'vitest';

import {
    countByHazard,
    formatRemaining,
    formatUtc,
    formatUtcTime,
} from '../src/lib/sigmet/format';
import { normalizeFeatureCollection } from '../src/lib/sigmet/normalize';
import { conusFeature, internationalFeature } from './fixtures/noaa';

describe('SIGMET presentation formatting', () => {
    it('formats the same instant in UTC without relying on the host timezone', () => {
        expect(formatUtcTime(0)).toBe('00:00 UTC');
        expect(formatUtc(0)).toBe('01 Jan 1970, 00:00 UTC');
        expect(formatUtc(Date.UTC(2026, 11, 19, 13, 50))).toBe('19 Dec 2026, 13:50 UTC');
        expect(formatUtc(null)).toBe('Not yet');
    });

    it.each([
        [0, 'Expired'],
        [30_000, '<1 min left'],
        [60_000, '1 min left'],
        [42 * 60_000, '42 min left'],
        [90 * 60_000, '1 h 30 min left'],
        [120 * 60_000, '2 h left'],
        [27 * 3_600_000, '1 d 3 h left'],
        [48 * 3_600_000, '2 d left'],
    ])('describes %i ms remaining as %s', (remaining, expected) => {
        expect(formatRemaining(1_000 + remaining, 1_000)).toBe(expected);
    });

    it('counts every hazard category and always returns all category keys', () => {
        const reports = [
            ...normalizeFeatureCollection(
                { type: 'FeatureCollection', features: [internationalFeature] },
                'international',
            ).reports,
            ...normalizeFeatureCollection(
                { type: 'FeatureCollection', features: [conusFeature] },
                'conus',
            ).reports,
        ];
        const counts = countByHazard(reports);
        expect(counts['volcanic-ash']).toBe(1);
        expect(counts.turbulence).toBe(1);
        expect(counts.icing).toBe(0);
        expect(Object.keys(counts)).toHaveLength(7);
    });
});
