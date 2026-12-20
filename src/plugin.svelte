<div class="plugin__mobile-header">{pluginTitle}</div>
<section class="plugin__content sigmet-panel" aria-label={pluginTitle}>
    <header class="sigmet-header">
        <div>
            <p class="eyebrow">Aviation weather overlays</p>
            <h1>{pluginTitle}</h1>
        </div>
        <button
            class="refresh-button"
            type="button"
            aria-label={$controller.isUpdating ? 'Refreshing SIGMET data' : 'Refresh SIGMET data'}
            disabled={$controller.isUpdating || !$controller.isOnline}
            on:click={() => controller.refresh()}
        >
            {$controller.isUpdating ? 'Refreshing…' : 'Refresh'}
        </button>
    </header>

    <p class="source-line">
        NOAA/NWS Aviation Weather Center · {#if $controller.snapshotAt}
            Updated {formatUtc($controller.snapshotAt)}
        {:else}
            Not updated yet
        {/if}
    </p>

    <div class="summary" role="status" aria-live="polite">
        {#if $controller.status === 'idle' || $controller.status === 'loading'}
            Loading active SIGMETs…
        {:else if $controller.status === 'ready'}
            {$controller.activeReports.length}
            {$controller.activeReports.length === 1 ? 'active SIGMET' : 'active SIGMETs'} worldwide
        {:else if $controller.status === 'stale'}
            Showing the last successful update from {formatUtc($controller.snapshotAt)}.
        {:else}
            SIGMET data is unavailable.
        {/if}
    </div>

    {#if !$controller.isOnline}
        <p class="notice notice-warning">
            You are offline. {#if $controller.snapshotAt}
                The map shows data from the last successful update until it expires.
            {:else}
                Data will load when the connection returns.
            {/if}
        </p>
    {/if}

    {#if $controller.status === 'stale'}
        <p class="notice notice-warning" role="alert">
            <strong>Data may be delayed.</strong>
            {$controller.error}
            {#if $controller.retryAt}
                Next automatic attempt: {formatUtcTime($controller.retryAt)}.
            {/if}
        </p>
    {:else if $controller.status === 'unavailable'}
        <p class="notice notice-error" role="alert">
            <strong>Unable to show live SIGMETs.</strong>
            {$controller.error ?? 'The source did not provide usable data.'}
            {#if $controller.isUpdating}
                Trying again now.
            {:else if $controller.retryAt}
                Next automatic attempt: {formatUtcTime($controller.retryAt)}.
            {/if}
        </p>
    {/if}

    {#if $controller.rejectedCount > 0}
        <p class="notice notice-warning">
            {$controller.rejectedCount}
            {$controller.rejectedCount === 1 ? 'source record was' : 'source records were'}
            omitted because their geometry, time, or report text was incomplete.
        </p>
    {/if}

    {#if $controller.activeReports.length > 0}
        <p class="interaction-hint">
            Click a shaded region on the map to open its report. Where regions overlap, click again
            to cycle through them.
        </p>
    {/if}

    {#if $controller.activeReports.length > 0}
        <section class="filter-section" aria-labelledby="hazard-filter-heading">
            <div class="section-heading">
                <h2 id="hazard-filter-heading">Hazard layers</h2>
                <span>{$controller.visibleReports.length} shown</span>
            </div>
            <div class="hazard-filters">
                {#each HAZARD_DEFINITIONS as hazard (hazard.key)}
                    <button
                        type="button"
                        class="hazard-chip"
                        class:is-off={!$controller.enabledHazards.includes(hazard.key)}
                        aria-pressed={$controller.enabledHazards.includes(hazard.key)}
                        title={`${$controller.enabledHazards.includes(hazard.key) ? 'Hide' : 'Show'} ${hazard.label} SIGMETs`}
                        style={`--hazard-color: ${HAZARD_PALETTES[hazard.key].fill}`}
                        on:click={() =>
                            controller.setHazardEnabled(
                                hazard.key,
                                !$controller.enabledHazards.includes(hazard.key),
                            )}
                    >
                        <span class="hazard-swatch" aria-hidden="true"></span>
                        {hazard.label}
                        <span class="chip-count">{categoryCounts[hazard.key]}</span>
                    </button>
                {/each}
            </div>
        </section>
    {/if}

    {#if selectedReport}
        <article
            class="detail-card"
            aria-labelledby="selected-sigmet-heading"
            bind:this={detailElement}
        >
            <div class="detail-topline">
                <span
                    class="hazard-pill"
                    style={`--hazard-color: ${HAZARD_PALETTES[selectedReport.hazardKey].fill}`}
                >
                    <span class="hazard-swatch" aria-hidden="true"></span>
                    {selectedReport.hazardLabel}
                    <span class="hazard-code">{selectedReport.hazardCode}</span>
                </span>
                <button
                    type="button"
                    class="text-button"
                    aria-label="Close SIGMET details"
                    on:click={() => controller.setSelectedId(null)}
                >
                    Close
                </button>
            </div>

            <h2 id="selected-sigmet-heading">
                {selectedReport.firName ?? selectedReport.firId ?? 'Area not specified'}
            </h2>
            <p class="remaining">{formatRemaining(selectedReport.validTo, $controller.now)}</p>

            <div class="detail-actions">
                <button
                    type="button"
                    class="primary-button"
                    on:click={() => focusReport(selectedReport.id)}
                >
                    Zoom to area
                </button>
                <button type="button" class="text-button" on:click={() => copyRawReport()}>
                    {copyStatus === 'copied' ? 'Copied' : 'Copy report'}
                </button>
                <span class="copy-status" aria-live="polite">
                    {copyStatus === 'failed' ? 'Copy failed; select the text below instead.' : ''}
                </span>
            </div>

            <dl class="details-grid">
                <div>
                    <dt>Valid from</dt>
                    <dd>{formatUtc(selectedReport.validFrom)}</dd>
                </div>
                <div>
                    <dt>Valid until</dt>
                    <dd>{formatUtc(selectedReport.validTo)}</dd>
                </div>
                {#if selectedReport.firId}
                    <div>
                        <dt>FIR ID</dt>
                        <dd>{selectedReport.firId}</dd>
                    </div>
                {/if}
                {#if selectedReport.issuer}
                    <div>
                        <dt>Issuer</dt>
                        <dd>{selectedReport.issuer}</dd>
                    </div>
                {/if}
                {#if selectedReport.seriesId}
                    <div>
                        <dt>Series</dt>
                        <dd>{selectedReport.seriesId}</dd>
                    </div>
                {/if}
                {#if selectedReport.base || selectedReport.top}
                    <div>
                        <dt>Altitude (source values)</dt>
                        <dd>{selectedReport.base ?? '—'} – {selectedReport.top ?? '—'}</dd>
                    </div>
                {/if}
                {#if selectedReport.motionDirection || selectedReport.motionSpeed || selectedReport.motionChange}
                    <div>
                        <dt>Movement</dt>
                        <dd>
                            {[
                                selectedReport.motionDirection,
                                selectedReport.motionSpeed,
                                selectedReport.motionChange,
                            ]
                                .filter(Boolean)
                                .join(' · ')}
                        </dd>
                    </div>
                {/if}
                {#if selectedReport.severity}
                    <div>
                        <dt>Severity</dt>
                        <dd>{selectedReport.severity}</dd>
                    </div>
                {/if}
                {#if selectedReport.qualifier}
                    <div class="detail-wide">
                        <dt>Qualifier</dt>
                        <dd>{selectedReport.qualifier}</dd>
                    </div>
                {/if}
                {#if selectedReport.receivedAt}
                    <div>
                        <dt>Source received</dt>
                        <dd>{formatUtc(selectedReport.receivedAt)}</dd>
                    </div>
                {/if}
            </dl>

            <div class="raw-report">
                <div class="raw-heading">
                    <h3>Original SIGMET</h3>
                    <span>Source text</span>
                </div>
                <textarea
                    class="raw-text"
                    readonly
                    rows="8"
                    spellcheck="false"
                    aria-label="Original SIGMET text"
                >{selectedReport.raw}</textarea>
            </div>
        </article>
    {/if}

    {#if $controller.activeReports.length > 0}
        <section class="reports-section" aria-labelledby="active-reports-heading">
            <div class="section-heading">
                <h2 id="active-reports-heading">Active reports</h2>
                <span>{$controller.visibleReports.length} shown</span>
            </div>
            {#if $controller.visibleReports.length === 0}
                <div class="empty-state">
                    <p>No reports match the selected hazards.</p>
                    <button type="button" class="text-button" on:click={() => enableAllHazards()}>
                        Show all hazards
                    </button>
                </div>
            {:else}
                <ul class="report-list">
                    {#each $controller.visibleReports as report (report.id)}
                        <li>
                            <button
                                type="button"
                                class="report-row"
                                class:is-selected={$controller.selectedId === report.id}
                                aria-pressed={$controller.selectedId === report.id}
                                on:click={() => selectReport(report.id, true)}
                            >
                                <span
                                    class="hazard-dot"
                                    style={`--hazard-color: ${HAZARD_PALETTES[report.hazardKey].fill}`}
                                    aria-hidden="true"
                                ></span>
                                <span class="report-copy">
                                    <span class="report-title">
                                        {report.firName ?? report.firId ?? 'Area not specified'}
                                    </span>
                                    <span class="report-meta">
                                        {report.hazardLabel} · until {formatUtcTime(report.validTo)} ·
                                        {formatRemaining(report.validTo, $controller.now)}
                                    </span>
                                </span>
                                <span class="row-end" aria-hidden="true">›</span>
                            </button>
                        </li>
                    {/each}
                </ul>
            {/if}
        </section>
    {:else if $controller.status === 'ready'}
        <div class="empty-state">
            <p>No active SIGMETs are reported by NOAA right now.</p>
        </div>
    {/if}

    <footer class="sigmet-footer">
        <p>
            <strong>Informational only.</strong>
            Always verify reports with official aviation weather services before making 
            flight-planning, navigation, dispatch, or operational decisions.
        </p>
        <p>
            Source:
            <a href="https://aviationweather.gov/gfa/#sigmet" target="_blank" rel="noopener noreferrer">
                NOAA/NWS Aviation Weather Center
            </a>
            · International and CONUS SIGMET map layers
        </p>
        <p>
            <a
                href="https://github.com/hry08/windy-plugin-sigmet"
                target="_blank"
                rel="noopener noreferrer"
            >
                Github repo
            </a>
        </p>
    </footer>
</section>

<script lang="ts">
    import { singleclick } from '@windy/singleclick';
    import { onDestroy, onMount, tick } from 'svelte';

    import { countByHazard, formatRemaining, formatUtc, formatUtcTime } from './lib/sigmet/format';
    import { HAZARD_DEFINITIONS } from './lib/sigmet/hazards';
    import { SigmetMapLayer } from './lib/sigmet/map-layer';
    import { HAZARD_PALETTES } from './lib/sigmet/map-style';
    import { SigmetController } from './lib/sigmet/state';
    import type { SigmetReport } from './lib/sigmet/types';
    import config from './pluginConfig';

    const pluginTitle = config.title.trim();
    const controller = new SigmetController();

    let mapLayer: SigmetMapLayer | null = null;
    let detailElement: HTMLElement | null = null;
    let selectedReport: SigmetReport | null = null;
    let selectedForCopy: string | null = null;
    let copyStatus: 'idle' | 'copied' | 'failed' = 'idle';
    let copyResetTimer: number | undefined;

    $: categoryCounts = countByHazard($controller.activeReports);
    $: selectedReport =
        $controller.selectedId === null
            ? null
            : $controller.visibleReports.find(report => report.id === $controller.selectedId) ?? null;
    $: if ((selectedReport?.id ?? null) !== selectedForCopy) {
        selectedForCopy = selectedReport?.id ?? null;
        copyStatus = 'idle';
    }
    $: if (mapLayer) {
        mapLayer.update($controller.visibleReports, $controller.selectedId);
    }

    function selectReport(id: string, focus: boolean): void {
        controller.setSelectedId(id);
        if (focus) {
            mapLayer?.focus(id);
        }
    }

    function focusReport(id: string): void {
        mapLayer?.focus(id);
    }

    function handleMapSingleClick(event: { lat: number; lon: number }): void {
        const latitude = Number(event.lat);
        const longitude = Number(event.lon);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
            return;
        }

        const id = mapLayer?.handleMapClick(latitude, longitude) ?? null;
        controller.setSelectedId(id);
        if (id !== null) {
            void tick().then(() => {
                detailElement?.scrollIntoView({ block: 'start', inline: 'nearest' });
            });
        }
    }

    function enableAllHazards(): void {
        for (const hazard of HAZARD_DEFINITIONS) {
            controller.setHazardEnabled(hazard.key, true);
        }
    }

    async function copyRawReport(): Promise<void> {
        const report = selectedReport;
        if (!report) {
            return;
        }
        try {
            await navigator.clipboard.writeText(report.raw);
            copyStatus = 'copied';
        } catch {
            copyStatus = 'failed';
        }
        if (copyResetTimer !== undefined) {
            window.clearTimeout(copyResetTimer);
        }
        copyResetTimer = window.setTimeout(() => {
            copyStatus = 'idle';
            copyResetTimer = undefined;
        }, 2_500);
    }

    onMount(() => {
        mapLayer = new SigmetMapLayer();
        singleclick.on(config.name, handleMapSingleClick);
        controller.start();
    });

    onDestroy(() => {
        singleclick.off(config.name, handleMapSingleClick);
        controller.stop();
        mapLayer?.destroy();
        mapLayer = null;
        if (copyResetTimer !== undefined) {
            window.clearTimeout(copyResetTimer);
        }
    });
</script>

<style>
    .sigmet-panel {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding-bottom: 18px;
        color: inherit;
        font-size: 13px;
        line-height: 1.45;
    }

    .sigmet-header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
    }

    .eyebrow {
        margin: 0 0 2px;
        color: #9fb0c5;
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
    }

    h1 {
        margin: 0;
        color: inherit;
        font-size: 25px;
        line-height: 1.15;
    }

    h2 {
        margin: 0;
        color: inherit;
        font-size: 14px;
        line-height: 1.3;
    }

    h3 {
        margin: 0;
        color: inherit;
        font-size: 12px;
        line-height: 1.3;
    }

    button {
        font: inherit;
    }

    button:focus-visible,
    a:focus-visible,
    textarea:focus-visible {
        outline: 2px solid #8fd3ff;
        outline-offset: 2px;
    }

    .refresh-button,
    .primary-button {
        flex: 0 0 auto;
        border: 1px solid rgba(255, 255, 255, 0.28);
        border-radius: 8px;
        background: rgba(255, 255, 255, 0.08);
        color: inherit;
        cursor: pointer;
        font-weight: 700;
    }

    .refresh-button {
        padding: 7px 10px;
        font-size: 11px;
    }

    .refresh-button:disabled {
        cursor: default;
        opacity: 0.55;
    }

    .primary-button {
        padding: 6px 10px;
        background: #dceeff;
        color: #142438;
    }

    .source-line,
    .summary,
    .remaining {
        margin: 0;
    }

    .source-line {
        color: #aebdcc;
        font-size: 11px;
    }

    .summary {
        color: inherit;
        font-weight: 700;
    }

    .interaction-hint {
        margin: 0;
        color: #cbd8e6;
        font-size: 11px;
        line-height: 1.5;
    }

    .notice {
        margin: 0;
        padding: 8px 10px;
        border-left: 3px solid #e9b949;
        border-radius: 4px;
        background: rgba(233, 185, 73, 0.1);
        font-size: 12px;
    }

    .notice strong {
        margin-right: 3px;
    }

    .notice-error {
        border-left-color: #ff7d7d;
        background: rgba(255, 125, 125, 0.11);
    }

    .section-heading {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 7px;
    }

    .section-heading span {
        color: #aebdcc;
        font-size: 10px;
        white-space: nowrap;
    }

    .hazard-filters {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
    }

    .hazard-chip {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 4px 7px;
        border: 1px solid rgba(255, 255, 255, 0.24);
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.07);
        color: inherit;
        cursor: pointer;
        font-size: 10px;
    }

    .hazard-chip.is-off {
        opacity: 0.42;
    }

    .hazard-swatch,
    .hazard-dot {
        display: inline-block;
        flex: 0 0 auto;
        background: var(--hazard-color);
    }

    .hazard-swatch {
        width: 8px;
        height: 8px;
        border: 1px solid rgba(255, 255, 255, 0.6);
        border-radius: 2px;
    }

    .chip-count {
        min-width: 10px;
        color: #cbd8e6;
        font-variant-numeric: tabular-nums;
        text-align: right;
    }

    .detail-card {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 11px;
        border: 1px solid rgba(255, 255, 255, 0.22);
        border-radius: 10px;
        background: rgba(12, 23, 38, 0.42);
    }

    .detail-topline,
    .detail-actions,
    .raw-heading {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
    }

    .detail-actions {
        justify-content: flex-start;
        flex-wrap: wrap;
    }

    .hazard-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 11px;
        font-weight: 700;
    }

    .hazard-code {
        padding: 1px 4px;
        border: 1px solid rgba(255, 255, 255, 0.25);
        border-radius: 3px;
        font-size: 10px;
        font-weight: 500;
    }

    .text-button {
        padding: 2px 0;
        border: 0;
        background: transparent;
        color: #b9ddff;
        cursor: pointer;
        font-size: 11px;
        text-decoration: underline;
        text-underline-offset: 2px;
    }

    .remaining {
        color: #b9ddff;
        font-size: 11px;
        font-weight: 700;
    }

    .copy-status {
        color: #e9c980;
        font-size: 10px;
    }

    .details-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px 12px;
        margin: 4px 0 0;
    }

    .details-grid div {
        min-width: 0;
    }

    .detail-wide {
        grid-column: 1 / -1;
    }

    .details-grid dt {
        margin-bottom: 1px;
        color: #9fb0c5;
        font-size: 9px;
        font-weight: 700;
        letter-spacing: 0.05em;
        text-transform: uppercase;
    }

    .details-grid dd {
        margin: 0;
        overflow-wrap: anywhere;
        font-size: 11px;
    }

    .raw-report {
        margin-top: 3px;
    }

    .raw-heading {
        margin-bottom: 4px;
    }

    .raw-heading span {
        color: #9fb0c5;
        font-size: 9px;
    }

    .raw-text {
        box-sizing: border-box;
        width: 100%;
        min-height: 80px;
        max-height: 190px;
        margin: 0;
        padding: 8px;
        overflow: auto;
        resize: vertical;
        border: 1px solid rgba(255, 255, 255, 0.14);
        border-radius: 5px;
        background: rgba(0, 0, 0, 0.22);
        color: inherit;
        font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
        font-size: 10px;
        line-height: 1.5;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        user-select: text;
    }

    .report-list {
        display: flex;
        flex-direction: column;
        gap: 4px;
        max-height: 330px;
        margin: 0;
        padding: 0 3px 0 0;
        overflow-y: auto;
        list-style: none;
    }

    .report-row {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        padding: 7px 8px;
        border: 1px solid transparent;
        border-radius: 7px;
        background: rgba(255, 255, 255, 0.055);
        color: inherit;
        cursor: pointer;
        text-align: left;
    }

    .report-row:hover {
        background: rgba(255, 255, 255, 0.11);
    }

    .report-row.is-selected {
        border-color: rgba(185, 221, 255, 0.7);
        background: rgba(185, 221, 255, 0.13);
    }

    .hazard-dot {
        width: 9px;
        height: 9px;
        border-radius: 50%;
    }

    .report-copy {
        display: flex;
        flex: 1 1 auto;
        flex-direction: column;
        min-width: 0;
    }

    .report-title {
        overflow: hidden;
        font-size: 11px;
        font-weight: 700;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .report-meta {
        color: #aebdcc;
        font-size: 10px;
        line-height: 1.4;
    }

    .row-end {
        color: #aebdcc;
        font-size: 18px;
        line-height: 1;
    }

    .empty-state {
        padding: 12px;
        border: 1px dashed rgba(255, 255, 255, 0.25);
        border-radius: 8px;
        color: #cbd8e6;
        font-size: 12px;
        text-align: center;
    }

    .empty-state p {
        margin: 0 0 5px;
    }

    .sigmet-footer {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding-top: 10px;
        border-top: 1px solid rgba(255, 255, 255, 0.15);
        color: #aebdcc;
        font-size: 10px;
        line-height: 1.5;
    }

    .sigmet-footer p {
        margin: 0;
    }

    .sigmet-footer strong {
        color: #e6c77d;
    }

    .sigmet-footer a {
        color: #b9ddff;
        text-decoration: underline;
    }

    @media (max-width: 400px) {
        .details-grid {
            grid-template-columns: 1fr;
        }

        .report-list {
            max-height: 260px;
        }
    }
</style>
