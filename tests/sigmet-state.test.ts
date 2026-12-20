import { describe, expect, it, vi } from 'vitest';

import { SigmetError } from '../src/lib/sigmet/errors';
import { normalizeFeatureCollection } from '../src/lib/sigmet/normalize';
import {
    POLL_INTERVAL_MS,
    REQUEST_TIMEOUT_MS,
    SigmetController,
    STALE_AFTER_MS,
    type SigmetRuntime,
    type SigmetState,
} from '../src/lib/sigmet/state';
import { conusFeature, internationalFeature } from './fixtures/noaa';
import type { SigmetLoadResult } from '../src/lib/sigmet/source';
import type { SigmetReport } from '../src/lib/sigmet/types';

const START = 1_800_000_000_000;

class FakeRuntime implements SigmetRuntime {
    private nextHandle = 1;
    private readonly timeouts = new Map<number, { at: number; callback: () => void }>();
    private readonly visibilityListeners = new Set<() => void>();
    private readonly onlineListeners = new Set<() => void>();

    current = START;
    visible = true;
    online = true;

    now = () => this.current;
    isVisible = () => this.visible;
    isOnline = () => this.online;

    setInterval(callback: () => void) {
        void callback;
        return this.nextHandle++;
    }

    clearInterval() {}

    setTimeout(callback: () => void, milliseconds: number) {
        const handle = this.nextHandle++;
        this.timeouts.set(handle, { at: this.current + milliseconds, callback });
        return handle;
    }

    clearTimeout(handle: number) {
        this.timeouts.delete(handle);
    }

    onVisibilityChange(callback: () => void) {
        this.visibilityListeners.add(callback);
        return () => this.visibilityListeners.delete(callback);
    }

    onOnline(callback: () => void) {
        this.onlineListeners.add(callback);
        return () => this.onlineListeners.delete(callback);
    }

    advance(milliseconds: number) {
        this.current += milliseconds;
    }

    get pendingTimeouts() {
        return this.timeouts.size;
    }

    fireTimeout() {
        for (const [handle, timeout] of [...this.timeouts]) {
            if (timeout.at <= this.current) {
                this.timeouts.delete(handle);
                timeout.callback();
            }
        }
    }

    fireVisibilityChange() {
        for (const listener of this.visibilityListeners) {
            listener();
        }
    }
}

function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((resolvePromise, rejectPromise) => {
        resolve = resolvePromise;
        reject = rejectPromise;
    });
    return { promise, resolve, reject };
}

function snapshot(reports: SigmetReport[], rejectedCount = 0): SigmetLoadResult {
    return {
        reports,
        rejectedCount,
        layerCounts: {
            international: reports.filter(report => report.layer === 'international').length,
            conus: reports.filter(report => report.layer === 'conus').length,
        },
    };
}

function fixtureReport(layer: 'international' | 'conus' = 'international'): SigmetReport {
    const feature = layer === 'international' ? internationalFeature : conusFeature;
    return normalizeFeatureCollection(
        { type: 'FeatureCollection', features: [feature] },
        layer,
    ).reports[0];
}

function currentReport(
    overrides: Partial<SigmetReport> = {},
    layer: 'international' | 'conus' = 'international',
): SigmetReport {
    return {
        ...fixtureReport(layer),
        validFrom: START - 60_000,
        validTo: START + 3_600_000,
        ...overrides,
    };
}

function operationError(code: 'http' | 'rate-limit', retryAfterMs?: number) {
    return new SigmetError(
        code,
        code === 'http'
            ? 'The NOAA SIGMET service returned HTTP 503.'
            : 'The NOAA SIGMET service is limiting requests.',
        {
            status: code === 'http' ? 503 : 429,
            retryAfterMs,
        },
    );
}

function readState(controller: SigmetController): SigmetState {
    let value: SigmetState | undefined;
    const unsubscribe = controller.subscribe(state => {
        value = state;
    });
    unsubscribe();
    return value!;
}

describe('SigmetController lifecycle', () => {
    it('shows loading, publishes a successful snapshot, and clears all state on stop', async () => {
        const runtime = new FakeRuntime();
        const request = deferred<SigmetLoadResult>();
        const load = vi.fn(() => request.promise);
        const controller = new SigmetController({ runtime, load });
        const states: SigmetState[] = [];
        controller.subscribe(state => states.push(state));

        controller.start();
        expect(load).toHaveBeenCalledTimes(1);
        expect(states.at(-1)).toMatchObject({ status: 'loading', isUpdating: true });

        const report = currentReport();
        request.resolve(snapshot([report], 2));
        await controller.refresh();
        expect(states.at(-1)).toMatchObject({
            status: 'ready',
            activeReports: [report],
            visibleReports: [report],
            snapshotAt: START,
            rejectedCount: 2,
            isUpdating: false,
            error: null,
            retryAt: null,
        });

        controller.stop();
        expect(states.at(-1)).toMatchObject({
            status: 'idle',
            activeReports: [],
            visibleReports: [],
            selectedId: null,
            snapshotAt: null,
            isUpdating: false,
        });
    });

    it('drops an expired report and its selection without waiting for a network refresh', async () => {
        const runtime = new FakeRuntime();
        const report = currentReport({ validTo: START + 90_000 });
        const load = vi.fn(async () => snapshot([report]));
        const controller = new SigmetController({ runtime, load });
        controller.start();
        await controller.refresh();
        controller.setSelectedId(report.id);
        expect(readState(controller).selectedId).toBe(report.id);

        runtime.advance(90_000);
        await controller.tick();
        expect(load).toHaveBeenCalledTimes(1);
        expect(readState(controller)).toMatchObject({
            activeReports: [],
            visibleReports: [],
            selectedId: null,
            status: 'ready',
        });
    });

    it('aborts an old load and prevents a late response from overwriting a new session', async () => {
        const runtime = new FakeRuntime();
        const oldRequest = deferred<SigmetLoadResult>();
        const oldReport = currentReport({ id: 'international:old', raw: 'old report' });
        const newReport = currentReport({ id: 'international:new', raw: 'new report' });
        const signals: AbortSignal[] = [];
        const load = vi.fn((signal: AbortSignal) => {
            signals.push(signal);
            return signals.length === 1 ? oldRequest.promise : Promise.resolve(snapshot([newReport]));
        });
        const controller = new SigmetController({ runtime, load });

        controller.start();
        controller.stop();
        expect(signals[0].aborted).toBe(true);

        controller.start();
        await controller.refresh();
        expect(readState(controller).visibleReports).toEqual([newReport]);

        oldRequest.resolve(snapshot([oldReport]));
        await Promise.resolve();
        await Promise.resolve();
        expect(readState(controller).visibleReports).toEqual([newReport]);
        controller.stop();
    });
});

describe('SigmetController refresh semantics', () => {
    it('preserves selection for the same report and clears it after a replacement', async () => {
        const runtime = new FakeRuntime();
        const first = currentReport();
        const replacement = currentReport({
            id: 'international:replacement',
            raw: 'replacement report',
        });
        const queue = [snapshot([first]), snapshot([first]), snapshot([replacement])];
        const load = vi.fn(async () => queue.shift()!);
        const controller = new SigmetController({ runtime, load });
        controller.start();
        await controller.refresh();
        controller.setSelectedId(first.id);

        runtime.advance(POLL_INTERVAL_MS);
        await controller.tick();
        expect(readState(controller).selectedId).toBe(first.id);

        runtime.advance(POLL_INTERVAL_MS);
        await controller.tick();
        expect(readState(controller).visibleReports).toEqual([replacement]);
        expect(readState(controller).selectedId).toBeNull();
    });

    it('keeps a recently successful snapshot as explicitly stale, then removes it at ten minutes', async () => {
        const runtime = new FakeRuntime();
        const report = currentReport({ validTo: START + 3_600_000 });
        let calls = 0;
        const load = vi.fn(async () => {
            calls += 1;
            if (calls > 1) {
                throw operationError('http');
            }
            return snapshot([report]);
        });
        const controller = new SigmetController({ runtime, load });
        controller.start();
        await controller.refresh();
        controller.setSelectedId(report.id);

        runtime.advance(POLL_INTERVAL_MS);
        await controller.tick();
        expect(readState(controller)).toMatchObject({
            status: 'stale',
            activeReports: [report],
            selectedId: report.id,
            error: 'The NOAA SIGMET service returned HTTP 503.',
            retryAt: START + POLL_INTERVAL_MS * 2,
        });

        runtime.advance(STALE_AFTER_MS - POLL_INTERVAL_MS);
        await controller.tick();
        expect(readState(controller)).toMatchObject({
            status: 'unavailable',
            activeReports: [],
            visibleReports: [],
            selectedId: null,
            snapshotAt: null,
        });
    });

    it('retains the previous snapshot during a refresh and only swaps it after success', async () => {
        const runtime = new FakeRuntime();
        const first = currentReport();
        const second = currentReport({ id: 'international:second', raw: 'second report' });
        const secondRequest = deferred<SigmetLoadResult>();
        let calls = 0;
        const load = vi.fn(() => {
            calls += 1;
            return calls === 1 ? Promise.resolve(snapshot([first])) : secondRequest.promise;
        });
        const controller = new SigmetController({ runtime, load });
        controller.start();
        await controller.refresh();

        runtime.advance(POLL_INTERVAL_MS);
        const refresh = controller.tick();
        expect(readState(controller).activeReports).toEqual([first]);
        expect(readState(controller).isUpdating).toBe(true);
        secondRequest.resolve(snapshot([second]));
        await refresh;
        expect(readState(controller).activeReports).toEqual([second]);
    });

    it('backs off on failures and honors a longer Retry-After value', async () => {
        const runtime = new FakeRuntime();
        const report = currentReport();
        let calls = 0;
        const load = vi.fn(async () => {
            calls += 1;
            if (calls === 1) {
                throw operationError('rate-limit', 900_000);
            }
            return snapshot([report]);
        });
        const controller = new SigmetController({ runtime, load });
        controller.start();
        await controller.refresh();
        expect(readState(controller)).toMatchObject({
            status: 'unavailable',
            retryAt: START + 900_000,
        });

        runtime.advance(POLL_INTERVAL_MS);
        await controller.tick();
        expect(load).toHaveBeenCalledTimes(1);
        runtime.advance(900_000 - POLL_INTERVAL_MS);
        await controller.tick();
        expect(load).toHaveBeenCalledTimes(2);
        expect(readState(controller).status).toBe('ready');
    });

    it('times out a stalled request and aborts its signal', async () => {
        const runtime = new FakeRuntime();
        const signals: AbortSignal[] = [];
        const load = vi.fn((signal: AbortSignal) => {
            signals.push(signal);
            return new Promise<SigmetLoadResult>(() => undefined);
        });
        const controller = new SigmetController({ runtime, load });
        controller.start();
        expect(signals[0].aborted).toBe(false);

        runtime.advance(REQUEST_TIMEOUT_MS);
        runtime.fireTimeout();
        await controller.refresh();

        expect(signals[0].aborted).toBe(true);
        expect(readState(controller)).toMatchObject({
            status: 'unavailable',
            isUpdating: false,
            error: 'The NOAA SIGMET service timed out.',
        });
        expect(runtime.pendingTimeouts).toBe(0);
    });

    it('cancels the request timeout immediately when stopped, even if the loader ignores abort', async () => {
        const runtime = new FakeRuntime();
        const signals: AbortSignal[] = [];
        const controller = new SigmetController({
            runtime,
            load: signal => {
                signals.push(signal);
                return new Promise<SigmetLoadResult>(() => undefined);
            },
        });
        controller.start();
        expect(runtime.pendingTimeouts).toBe(1);

        controller.stop();
        expect(signals[0].aborted).toBe(true);
        expect(runtime.pendingTimeouts).toBe(0);
        expect(readState(controller)).toMatchObject({
            status: 'idle',
            activeReports: [],
            isUpdating: false,
        });
    });

    it('does not fetch while hidden or offline, and resumes when the runtime is available', async () => {
        const runtime = new FakeRuntime();
        runtime.visible = false;
        const report = currentReport();
        const load = vi.fn(async () => snapshot([report]));
        const controller = new SigmetController({ runtime, load });

        controller.start();
        await controller.tick();
        expect(load).not.toHaveBeenCalled();

        runtime.visible = true;
        runtime.fireVisibilityChange();
        await controller.refresh();
        expect(load).toHaveBeenCalledTimes(1);
        controller.stop();

        runtime.online = false;
        controller.start();
        await controller.refresh();
        expect(readState(controller)).toMatchObject({
            isOnline: false,
            error: 'You are offline. SIGMET data will refresh when the connection returns.',
        });
        expect(load).toHaveBeenCalledTimes(1);
        controller.stop();
    });
});

describe('filters and empty results', () => {
    it('shows only enabled hazard categories and clears selection hidden by a filter', async () => {
        const runtime = new FakeRuntime();
        const turbulence = currentReport({}, 'conus');
        const ash = currentReport();
        const controller = new SigmetController({
            runtime,
            load: async () => snapshot([ash, turbulence]),
        });
        controller.start();
        await controller.refresh();

        expect(readState(controller).visibleReports).toEqual([turbulence, ash]);
        controller.setSelectedId(ash.id);
        controller.setHazardEnabled('volcanic-ash', false);
        expect(readState(controller).visibleReports).toEqual([turbulence]);
        expect(readState(controller).selectedId).toBeNull();

        controller.setHazardEnabled('volcanic-ash', true);
        expect(readState(controller).visibleReports).toHaveLength(2);
    });

    it('treats a valid empty collection as ready rather than unavailable', async () => {
        const runtime = new FakeRuntime();
        const controller = new SigmetController({
            runtime,
            load: async () => snapshot([]),
        });
        controller.start();
        await controller.refresh();
        expect(readState(controller)).toMatchObject({
            status: 'ready',
            activeReports: [],
            visibleReports: [],
            error: null,
        });
    });
});
