import { map } from '@windy/map';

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
    private readonly handleSelect: (id: string) => void;

    constructor(handleSelect: (id: string) => void) {
        this.handleSelect = handleSelect;
    }

    update(reports: readonly SigmetReport[], selectedId: string | null): void {
        const nextKey = JSON.stringify([selectedId, ...reports.map(report => report.id)]);
        if (nextKey === this.renderedKey) {
            return;
        }

        this.reportsById = new Map(reports.map(report => [report.id, report]));
        const collection = buildFeatureCollection(reports);
        const nextLayer = new L.GeoJSON(collection, {
            style: feature => {
                const id = String((feature.properties as { sigmetId?: string }).sigmetId ?? '');
                const report = this.reportsById.get(id);
                return report ? styleForReport(report, report.id === selectedId) : {};
            },
            onEachFeature: (feature, featureLayer) => {
                const id = String((feature.properties as { sigmetId?: string }).sigmetId ?? '');
                featureLayer.on('click', (event: any) => {
                    if (event.originalEvent) {
                        const domEvent = (L as any).DomEvent;
                        if (typeof domEvent?.stopPropagation === 'function') {
                            domEvent.stopPropagation(event.originalEvent);
                        } else {
                            event.originalEvent.stopPropagation?.();
                        }
                    }
                    if (this.reportsById.has(id)) {
                        this.handleSelect(id);
                    }
                });
            },
        });

        const previousLayer = this.layer;
        map.addLayer(nextLayer);
        this.layer = nextLayer;
        this.renderedKey = nextKey;
        previousLayer?.remove();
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
    }
}
