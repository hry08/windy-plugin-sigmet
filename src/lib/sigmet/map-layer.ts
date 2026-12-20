import { map } from '@windy/map';

import { pickReportForClick } from './hit-test';
import {
    boundsForGeometry,
    buildFeatureCollection,
    styleForReport,
} from './map-style';
import type { SigmetReport } from './types';

export class SigmetMapLayer {
    private layer: L.GeoJSON | null = null;
    private renderedKey = '';
    private reportsById = new Map<string, SigmetReport>();
    private reports: ReadonlyArray<SigmetReport> = [];
    private selectedId: string | null = null;

    update(reports: ReadonlyArray<SigmetReport>, selectedId: string | null): void {
        this.reports = reports;
        this.selectedId = selectedId;
        const nextKey = JSON.stringify([selectedId, ...reports.map(report => report.id)]);
        if (nextKey === this.renderedKey) {
            return;
        }

        this.reportsById = new Map(reports.map(report => [report.id, report]));
        const collection = buildFeatureCollection(reports);
        const nextLayer = new L.GeoJSON(collection, {
            interactive: false,
            style: feature => {
                const id = String((feature.properties as { sigmetId?: string }).sigmetId ?? '');
                const report = this.reportsById.get(id);
                return report ? styleForReport(report, report.id === selectedId) : {};
            },
        });

        const previousLayer = this.layer;
        map.addLayer(nextLayer);
        this.layer = nextLayer;
        this.renderedKey = nextKey;
        previousLayer?.remove();
    }

    handleMapClick(latitude: number, longitude: number): string | null {
        this.selectedId = pickReportForClick(
            this.reports,
            latitude,
            longitude,
            this.selectedId,
        );
        return this.selectedId;
    }

    focus(reportId: string): boolean {
        const report = this.reportsById.get(reportId);
        if (!report || !this.layer) {
            return false;
        }
        const bounds = boundsForGeometry(report.geometry);
        if (!bounds) {
            return false;
        }

        map.fitBounds(
            [
                [bounds.south, bounds.west],
                [bounds.north, bounds.east],
            ],
            { padding: [48, 48], maxZoom: 7 },
        );
        return true;
    }

    destroy(): void {
        this.layer?.remove();
        this.layer = null;
        this.renderedKey = '';
        this.reportsById.clear();
        this.reports = [];
        this.selectedId = null;
    }
}
