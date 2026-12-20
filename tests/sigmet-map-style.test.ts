import { describe, expect, it } from 'vitest';

import {
    boundsForGeometry,
    buildFeatureCollection,
    HAZARD_PALETTES,
    styleForReport,
} from '../src/lib/sigmet/map-style';
import { normalizeFeatureCollection } from '../src/lib/sigmet/normalize';
import { conusFeature, internationalFeature } from './fixtures/noaa';
import type { SigmetReport } from '../src/lib/sigmet/types';

function reports(): SigmetReport[] {
    return [
        normalizeFeatureCollection(
            { type: 'FeatureCollection', features: [internationalFeature] },
            'international',
        ).reports[0],
        normalizeFeatureCollection(
            { type: 'FeatureCollection', features: [conusFeature] },
            'conus',
        ).reports[0],
    ];
}

describe('SIGMET map presentation', () => {
    it('builds one keyed GeoJSON feature per visible report without rewriting geometry', () => {
        const [ash, turbulence] = reports();
        const collection = buildFeatureCollection([turbulence, ash]);

        expect(collection.type).toBe('FeatureCollection');
        expect(collection.features).toHaveLength(2);
        expect(collection.features[0]).toMatchObject({
            type: 'Feature',
            id: turbulence.id,
            properties: { sigmetId: turbulence.id },
        });
        expect(collection.features[1].geometry).toBe(ash.geometry);
        expect(buildFeatureCollection([])).toEqual({ type: 'FeatureCollection', features: [] });
    });

    it('provides a palette for every normalized hazard and emphasizes the selection', () => {
        const [ash, turbulence] = reports();
        expect(Object.keys(HAZARD_PALETTES).sort()).toEqual(
            ['icing', 'mountain-wave', 'other', 'thunderstorm', 'tropical-cyclone', 'turbulence', 'volcanic-ash'].sort(),
        );

        const normal = styleForReport(ash, false);
        const selected = styleForReport(ash, true);
        expect(normal).toMatchObject({
            fillColor: HAZARD_PALETTES['volcanic-ash'].fill,
            weight: 1.5,
            fillOpacity: 0.22,
        });
        expect(selected).toMatchObject({
            fillColor: normal.fillColor,
            color: '#ffffff',
            weight: 4,
            fillOpacity: 0.44,
        });
        expect(styleForReport(turbulence, false).fillColor).not.toBe(normal.fillColor);
    });

    it('computes bounds from source coordinates for Polygon and MultiPolygon reports', () => {
        const [ash] = reports();
        expect(boundsForGeometry(ash.geometry)).toEqual({
            south: -0.1,
            west: -77.833,
            north: 0,
            east: -77.65,
        });

        const multi = {
            type: 'MultiPolygon' as const,
            coordinates: [
                [[[20, 20], [21, 20], [21, 21], [20, 20]]],
                [[[24, 24], [25, 24], [25, 25], [24, 24]]],
            ],
        };
        expect(boundsForGeometry(multi)).toEqual({ south: 20, west: 20, north: 25, east: 25 });
    });
});
