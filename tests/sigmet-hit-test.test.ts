import { describe, expect, it } from 'vitest';

import {
    geometryContainsPoint,
    pickReportForClick,
    reportsAtPoint,
} from '../src/lib/sigmet/hit-test';
import { normalizeFeatureCollection } from '../src/lib/sigmet/normalize';
import { internationalFeature } from './fixtures/noaa';
import type { SigmetGeometry, SigmetReport } from '../src/lib/sigmet/types';

const square: SigmetGeometry = {
    type: 'Polygon',
    coordinates: [
        [
            [0, 0],
            [10, 0],
            [10, 10],
            [0, 10],
            [0, 0],
        ],
    ],
};

const report = normalizeFeatureCollection(
    { type: 'FeatureCollection', features: [internationalFeature] },
    'international',
).reports[0];

function withShape(id: string, geometry: SigmetGeometry): SigmetReport {
    return { ...report, id, geometry };
}

describe('SIGMET point-in-polygon matching', () => {
    it('matches points inside a polygon and excludes points outside', () => {
        expect(geometryContainsPoint(square, 5, 5)).toBe(true);
        expect(geometryContainsPoint(square, 50, 5)).toBe(false);
        expect(geometryContainsPoint(square, 10, 10)).toBe(true);
        expect(geometryContainsPoint(square, Number.NaN, 5)).toBe(false);
    });

    it('excludes holes but still treats the hole boundary as part of the area', () => {
        const withHole: SigmetGeometry = {
            type: 'Polygon',
            coordinates: [
                square.coordinates[0],
                [
                    [3, 3],
                    [3, 7],
                    [7, 7],
                    [7, 3],
                    [3, 3],
                ],
            ],
        };
        expect(geometryContainsPoint(withHole, 5, 5)).toBe(false);
        expect(geometryContainsPoint(withHole, 2, 2)).toBe(true);
        expect(geometryContainsPoint(withHole, 3, 5)).toBe(true);
    });

    it('matches any part of a MultiPolygon', () => {
        const multi: SigmetGeometry = {
            type: 'MultiPolygon',
            coordinates: [
                square.coordinates,
                [
                    [
                        [20, 20],
                        [22, 20],
                        [22, 22],
                        [20, 20],
                    ],
                ],
            ],
        };
        expect(geometryContainsPoint(multi, 5, 5)).toBe(true);
        expect(geometryContainsPoint(multi, 21, 21)).toBe(true);
        expect(geometryContainsPoint(multi, 15, 15)).toBe(false);
    });

    it('handles a ring that crosses the antimeridian without wrapping the wrong way', () => {
        const dateline = {
            type: 'Polygon' as const,
            coordinates: [
                [
                    [179, 0],
                    [-179, 0],
                    [-179, 10],
                    [179, 10],
                    [179, 0],
                ],
            ],
        };
        expect(geometryContainsPoint(dateline, 5, 180)).toBe(true);
        expect(geometryContainsPoint(dateline, 5, -179.5)).toBe(true);
        expect(geometryContainsPoint(dateline, 5, 179.5)).toBe(true);
        expect(geometryContainsPoint(dateline, 5, 0)).toBe(false);
    });

    it('returns only matching reports in draw order', () => {
        const bottom = withShape('bottom', square);
        const top = withShape('top', {
            type: 'Polygon',
            coordinates: [
                [
                    [4, 4],
                    [10, 4],
                    [10, 10],
                    [4, 10],
                    [4, 4],
                ],
            ],
        });
        expect(reportsAtPoint([bottom, top], 6, 6).map(item => item.id)).toEqual(['bottom', 'top']);
        expect(reportsAtPoint([bottom, top], 50, 50)).toEqual([]);
    });

    it('selects the topmost report first and cycles through overlapping reports on repeat clicks', () => {
        const first = withShape('first', square);
        const second = withShape('second', square);
        const third = withShape('third', square);
        const reports = [first, second, third];

        expect(pickReportForClick(reports, 5, 5, null)).toBe('third');
        expect(pickReportForClick(reports, 5, 5, 'third')).toBe('second');
        expect(pickReportForClick(reports, 5, 5, 'second')).toBe('first');
        expect(pickReportForClick(reports, 5, 5, 'first')).toBe('third');
        expect(pickReportForClick(reports, 50, 50, 'first')).toBeNull();
    });
});
