import { SigmetError } from './errors';
import { HAZARD_DEFINITIONS } from './hazards';
import { loadSigmetSnapshot, type SigmetLoadResult } from './source';
import { isActiveAt } from './time';
import type { HazardKey, SigmetReport } from './types';

export const POLL_INTERVAL_MS = 120_000;
export const TICK_INTERVAL_MS = 30_000;
export const STALE_AFTER_MS = 600_000;
export const REQUEST_TIMEOUT_MS = 15_000;
export const MAX_BACKOFF_MS = 600_000;

export type SigmetStatus = 'idle' | 'loading' | 'ready' | 'stale' | 'unavailable';

export interface SigmetState {
    status: SigmetStatus;
    activeReports: ReadonlyArray<SigmetReport>;
    visibleReports: ReadonlyArray<SigmetReport>;
    selectedId: string | null;
    enabledHazards: ReadonlyArray<HazardKey>;
    now: number;
    snapshotAt: number | null;
    rejectedCount: number;
    error: string | null;
    isUpdating: boolean;
    isOnline: boolean;
    retryAt: number | null;
}

export interface SigmetRuntime {
    now(): number;
    isVisible(): boolean;
    isOnline(): boolean;
    setInterval(callback: () => void, milliseconds: number): number;
    clearInterval(handle: number): void;
    setTimeout(callback: () => void, milliseconds: number): number;
    clearTimeout(handle: number): void;
    onVisibilityChange(callback: () => void): () => void;
    onOnline(callback: () => void): () => void;
}

export type SigmetLoader = (signal: AbortSignal) => Promise<SigmetLoadResult>;

interface ControllerDependencies {
    load?: SigmetLoader;
    runtime?: SigmetRuntime;
}

function createBrowserRuntime(): SigmetRuntime {
    return {
        now: () => Date.now(),
        isVisible: () => document.visibilityState === 'visible',
        isOnline: () => navigator.onLine,
        setInterval: (callback, milliseconds) => window.setInterval(callback, milliseconds),
        clearInterval: handle => window.clearInterval(handle),
        setTimeout: (callback, milliseconds) => window.setTimeout(callback, milliseconds),
        clearTimeout: handle => window.clearTimeout(handle),
        onVisibilityChange: callback => {
            document.addEventListener('visibilitychange', callback);
            return () => document.removeEventListener('visibilitychange', callback);
        },
        onOnline: callback => {
            window.addEventListener('online', callback);
            return () => window.removeEventListener('online', callback);
        },
    };
}

function friendlyError(error: unknown): string {
    if (error instanceof SigmetError) {
        return error.message;
    }
    if (error instanceof DOMException && error.name === 'TimeoutError') {
        return 'The NOAA SIGMET service timed out.';
    }
    return 'NOAA SIGMET data is currently unavailable.';
}

function sortReports(reports: SigmetReport[]): SigmetReport[] {
    const hazardOrder = new Map(
        HAZARD_DEFINITIONS.map((definition, index) => [definition.key, index]),
    );
    return [...reports].sort((left, right) => {
        const byHazard =
            (hazardOrder.get(left.hazardKey) ?? hazardOrder.size) -
            (hazardOrder.get(right.hazardKey) ?? hazardOrder.size);
        if (byHazard !== 0) {
            return byHazard;
        }
        const byArea = (left.firName ?? left.firId ?? '').localeCompare(
            right.firName ?? right.firId ?? '',
        );
        return byArea || left.validTo - right.validTo || left.id.localeCompare(right.id);
    });
}

export class SigmetController {
    private readonly load: SigmetLoader;
    private readonly runtime: SigmetRuntime;
    private readonly listeners = new Set<(state: SigmetState) => void>();
    private readonly enabledHazards: HazardKey[] = HAZARD_DEFINITIONS.map(item => item.key);
    private readonly unsubscribers: (() => void)[] = [];

    private reports: SigmetReport[] = [];
    private selectedId: string | null = null;
    private snapshotAt: number | null = null;
    private rejectedCount = 0;
    private error: string | null = null;
    private status: SigmetStatus = 'idle';
    private started = false;
    private generation = 0;
    private failureCount = 0;
    private nextAttemptAt = 0;
    private inFlight: Promise<void> | null = null;
    private abortController: AbortController | null = null;
    private intervalHandle: number | null = null;
    private state: SigmetState;

    constructor(dependencies: ControllerDependencies = {}) {
        this.runtime = dependencies.runtime ?? createBrowserRuntime();
        this.load =
            dependencies.load ??
            (signal => loadSigmetSnapshot((input, init) => fetch(input, init), signal));
        this.state = {
            status: 'idle',
            activeReports: [],
            visibleReports: [],
            selectedId: null,
            enabledHazards: [...this.enabledHazards],
            now: this.runtime.now(),
            snapshotAt: null,
            rejectedCount: 0,
            error: null,
            isUpdating: false,
            isOnline: this.runtime.isOnline(),
            retryAt: null,
        };
    }

    subscribe(listener: (state: SigmetState) => void): () => void {
        this.listeners.add(listener);
        listener(this.state);
        return () => {
            this.listeners.delete(listener);
        };
    }

    start(): void {
        if (this.started) {
            return;
        }
        this.started = true;
        this.failureCount = 0;
        this.nextAttemptAt = 0;
        this.error = null;
        this.unsubscribers.push(
            this.runtime.onVisibilityChange(() => void this.tick()),
            this.runtime.onOnline(() => void this.tick()),
        );
        this.intervalHandle = this.runtime.setInterval(() => void this.tick(), TICK_INTERVAL_MS);
        void this.tick();
    }

    stop(): void {
        if (!this.started) {
            return;
        }
        this.started = false;
        this.generation += 1;
        this.abortController?.abort();
        this.abortController = null;
        this.inFlight = null;
        if (this.intervalHandle !== null) {
            this.runtime.clearInterval(this.intervalHandle);
            this.intervalHandle = null;
        }
        for (const unsubscribe of this.unsubscribers.splice(0)) {
            unsubscribe();
        }
        this.reports = [];
        this.selectedId = null;
        this.snapshotAt = null;
        this.rejectedCount = 0;
        this.error = null;
        this.status = 'idle';
        this.failureCount = 0;
        this.nextAttemptAt = 0;
        this.updateState(this.runtime.now(), { isUpdating: false, retryAt: null });
    }

    async tick(): Promise<void> {
        if (!this.started) {
            return;
        }

        const now = this.runtime.now();
        const online = this.runtime.isOnline();
        let patch: Partial<SigmetState> = { isOnline: online };

        if (!online && this.snapshotAt === null && this.status === 'idle') {
            this.error = 'You are offline. SIGMET data will refresh when the connection returns.';
        }

        if (this.snapshotAt !== null && now - this.snapshotAt >= STALE_AFTER_MS) {
            this.reports = [];
            this.snapshotAt = null;
            this.rejectedCount = 0;
            this.selectedId = null;
            this.status = 'unavailable';
            this.error =
                this.error ??
                'SIGMET data is too old to display. It will refresh automatically when possible.';
            this.nextAttemptAt = now;
            patch = { ...patch, retryAt: this.nextAttemptAt };
        }

        this.updateState(now, patch);

        if (
            online &&
            this.runtime.isVisible() &&
            !this.inFlight &&
            now >= this.nextAttemptAt
        ) {
            await this.refresh();
        }
    }

    refresh(): Promise<void> {
        if (!this.started) {
            return Promise.resolve();
        }
        if (this.inFlight) {
            return this.inFlight;
        }
        if (!this.runtime.isOnline()) {
            this.error = 'You are offline. SIGMET data will refresh when the connection returns.';
            this.updateState(this.runtime.now(), { isOnline: false });
            return Promise.resolve();
        }

        const task = this.performRefresh();
        this.inFlight = task;
        void task.finally(() => {
            if (this.inFlight === task) {
                this.inFlight = null;
            }
        });
        return task;
    }

    setSelectedId(id: string | null): void {
        this.selectedId = id;
        this.updateState(this.runtime.now());
    }

    setHazardEnabled(key: HazardKey, enabled: boolean): void {
        const index = this.enabledHazards.indexOf(key);
        if (enabled && index === -1) {
            this.enabledHazards.push(key);
            this.enabledHazards.sort(
                (left, right) =>
                    HAZARD_DEFINITIONS.findIndex(item => item.key === left) -
                    HAZARD_DEFINITIONS.findIndex(item => item.key === right),
            );
        } else if (!enabled && index !== -1) {
            this.enabledHazards.splice(index, 1);
        } else {
            return;
        }
        this.updateState(this.runtime.now());
    }

    private updateState(now: number, patch: Partial<SigmetState> = {}): void {
        const activeReports = sortReports(
            this.reports.filter(report => isActiveAt(report, now)),
        );
        const enabled = new Set(this.enabledHazards);
        const visibleReports = activeReports.filter(report => enabled.has(report.hazardKey));
        if (
            this.selectedId !== null &&
            !visibleReports.some(report => report.id === this.selectedId)
        ) {
            this.selectedId = null;
        }

        this.state = {
            ...this.state,
            status: this.status,
            activeReports,
            visibleReports,
            selectedId: this.selectedId,
            enabledHazards: [...this.enabledHazards],
            now,
            snapshotAt: this.snapshotAt,
            rejectedCount: this.rejectedCount,
            error: this.error,
            retryAt:
                (this.status === 'stale' || this.status === 'unavailable') &&
                this.nextAttemptAt > now
                    ? this.nextAttemptAt
                    : null,
            ...patch,
        };

        for (const listener of this.listeners) {
            listener(this.state);
        }
    }

    private async performRefresh(): Promise<void> {
        const generation = this.generation;
        const controller = new AbortController();
        this.abortController = controller;
        const startedStatus: SigmetStatus =
            this.snapshotAt === null && this.status === 'idle' ? 'loading' : this.status;
        this.status = startedStatus;
        this.updateState(this.runtime.now(), { isUpdating: true });

        try {
            const result = await this.loadWithTimeout(controller, REQUEST_TIMEOUT_MS);
            if (!this.isCurrent(generation)) {
                return;
            }
            const now = this.runtime.now();
            this.reports = result.reports;
            this.snapshotAt = now;
            this.rejectedCount = result.rejectedCount;
            this.error = null;
            this.status = 'ready';
            this.failureCount = 0;
            this.nextAttemptAt = now + POLL_INTERVAL_MS;
            this.updateState(now, { isUpdating: false });
        } catch (error) {
            if (!this.isCurrent(generation)) {
                return;
            }
            const now = this.runtime.now();
            this.failureCount += 1;
            this.error = friendlyError(error);
            const backoff = Math.min(
                MAX_BACKOFF_MS,
                POLL_INTERVAL_MS * 2 ** (this.failureCount - 1),
            );
            const retryAfter = error instanceof SigmetError ? error.retryAfterMs ?? 0 : 0;
            this.nextAttemptAt = now + Math.max(backoff, retryAfter);

            if (this.snapshotAt !== null && now - this.snapshotAt < STALE_AFTER_MS) {
                this.status = 'stale';
            } else {
                this.status = 'unavailable';
                this.reports = [];
                this.snapshotAt = null;
                this.rejectedCount = 0;
                this.selectedId = null;
            }
            this.updateState(now, { isUpdating: false });
        } finally {
            if (generation === this.generation && this.started) {
                this.abortController = null;
                this.updateState(this.runtime.now(), { isUpdating: false });
            }
        }
    }

    private isCurrent(generation: number): boolean {
        return this.started && generation === this.generation;
    }

    private loadWithTimeout(
        controller: AbortController,
        milliseconds: number,
    ): Promise<SigmetLoadResult> {
        const timeoutError = new SigmetError('timeout', 'The NOAA SIGMET service timed out.');
        const runtime = this.runtime;
        return new Promise((resolve, reject) => {
            let settled = false;
            let timeoutHandle: number | null = null;

            function onAbort() {
                finish(() => reject(new DOMException('The request was aborted.', 'AbortError')));
            }

            function cleanup() {
                controller.signal.removeEventListener('abort', onAbort);
                if (timeoutHandle !== null) {
                    runtime.clearTimeout(timeoutHandle);
                    timeoutHandle = null;
                }
            }

            function finish(settle: () => void) {
                if (settled) {
                    return;
                }
                settled = true;
                cleanup();
                settle();
            }

            controller.signal.addEventListener('abort', onAbort, { once: true });
            timeoutHandle = runtime.setTimeout(() => {
                finish(() => reject(timeoutError));
                controller.abort();
            }, milliseconds);

            let request: Promise<SigmetLoadResult>;
            try {
                request = this.load(controller.signal);
            } catch (error) {
                finish(() => reject(error));
                return;
            }

            request.then(
                result => finish(() => resolve(result)),
                error => finish(() => reject(error)),
            );
        });
    }
}
