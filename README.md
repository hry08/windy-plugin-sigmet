# SIGMETs for Windy

A [Windy](https://www.windy.com) plugin that shows active SIGMET areas on the Windy map. It reads the public NOAA/NWS Aviation Weather Center SIGMET map layers directly in the browser, draws their polygons, and lets users inspect the original aviation weather report.

![screenshot](src/screenshot.jpg)


## What it does

- Shows currently valid International and CONUS SIGMET polygons from NOAA/NWS.
- Groups reports by hazard: thunderstorm, turbulence, icing, volcanic ash, mountain wave, tropical cyclone, and other. The original hazard code is always visible in details.
- Lets users hide hazard categories. The map and the report list use the same filtered set.
- Click a shaded area on the map to open the matching report and scroll its details into view. Clicking outside the areas clears the selection. When reports overlap, repeated clicks at the same point cycle through every matching report.
- Opens the same details from a report row. Details include the flight information region, issuer and series when supplied, UTC validity period, source altitude and movement values, and the complete original message.
- Provides a **Zoom to area** action and a button to copy the original report. The message is also shown in a selectable, read-only text area.
- Rechecks expiry while it is open and refreshes data in the background without moving the map.

Colors help distinguish overlapping hazard areas, but they are never the only information: filters, rows, and details all contain text labels.

## Install plugin

`SIGMETs` runs inside Windy and is installed through Windy's plugin page. It is not a standalone app or browser extension.

1. Open [Windy's plugin page](https://www.windy.com/plugins) in a desktop or mobile web browser.
2. Find **SIGMETs** in the plugin list and choose its install action. 
3. Open Windy's main menu, select **Plugins**, and choose **SIGMETs**. 
4. New versions are installed through Windy when available. Closing the panel removes the overlay and stops background updates until you reopen the plugin.

Only install a direct URL received from the publisher or another trusted source. SIGMETs itself requires no API key or separate account.

## Data source

| Source | NOAA layer | Purpose |
| --- | --- | --- |
| [NOAA/NWS Aviation Weather Center map service](https://mapservices.weather.noaa.gov/vector/rest/services/aviation/awc_aviation_weather/MapServer) | `112` International SIGMET | SIGMET reports outside the contiguous United States as published by NOAA |
| Same official service | `111` CONUS SIGMET | Domestic SIGMET reports for the contiguous United States |

The [Aviation Weather Center SIGMET page](https://aviationweather.gov/gfa/#sigmet) is linked from the plugin footer.

The plugin queries these fixed HTTPS Feature Layers with GeoJSON output and WGS 84 coordinates. It uses only the fields it displays, orders pages by record ID, and reads every page. A record is not accepted just because it appears in the response: geometry, timestamps, and report text must pass validation.

The plugin requests the map service directly from the browser. It does not use the separate AWC text Data API, which does not permit cross-origin browser requests, and it does not route requests through a custom server or a public proxy. There are no API keys, cookies, analytics, or user-location requests. Source text is rendered as text, never as HTML.

## Validity, updates, and failure handling

Times in the panel are UTC. International-layer timestamp strings are parsed with their explicit UTC offset. CONUS validity and source receipt times are epoch milliseconds. The browser's local timezone is never used for interpretation.

A report is active when `validFrom <= now < validTo`. Reports that are not yet valid and reports that have reached their end time are not drawn. The plugin reassesses this every 30 seconds, so a report disappears even if no network refresh has completed.

While the plugin is open, the page is visible, and the browser is online, it refreshes every two minutes. Only one request cycle can run at a time. Closing the plugin aborts the active request and removes its timers, subscriptions, and map layer. Results from a stopped or superseded session are discarded.

Both source layers must be fetched and parsed successfully before a new snapshot replaces the displayed one. A transient failure does not replace good data with half a global view. Instead:

- The last successful complete snapshot stays visible for at most ten minutes and is marked **Data may be delayed** with the last update time and error.
- Expired reports are still removed immediately from that snapshot.
- At ten minutes the snapshot is removed, including its polygons and selection. A retry continues automatically.
- Failed requests use bounded exponential backoff. A longer `Retry-After` value from the source is honored. A first load failure shows an unavailable state, not an empty map that could be mistaken for "no SIGMETs".
- Records with invalid geometry, invalid validity times, or missing source text are skipped. The panel reports how many source records were omitted. A layer that cannot be paged completely makes the refresh fail rather than producing a partial snapshot.

Snapshots are held in memory only. Reopening the plugin starts with a fresh request.

## Development

Requirements: Node.js 20 or newer and npm. The template uses TypeScript, Svelte 4, Rollup, and Windy's Leaflet GL API.

```sh
npm install
npm start
```

The development server serves the plugin at `https://localhost:9999/plugin.js`. Load that URL from Windy's developer mode. This repository does not run a browser test suite; integration with the live Windy page is a manual maintainer check.

Useful commands:

```sh
npm run build     # clean, build both bundles, and copy package metadata into dist/
npm test          # run offline unit tests with Vitest
npm run check     # run svelte-check, including TypeScript diagnostics
npm run test:watch
```

`npm run build` is implemented with a Node script and works in Windows and POSIX shells. It writes the module and minified module to `dist/`.

### Configuration note

Windy's plugin validator requires the title to be longer than seven characters. The source configuration therefore uses `SIGMETs ` with one trailing space. The plugin trims it at the point of display, so the plugin and panel heading read `SIGMETs`.

## Code layout

| Path | Responsibility |
| --- | --- |
| `src/plugin.svelte` | English panel, detail view, list, filters, accessibility, map/controller lifecycle |
| `src/pluginConfig.ts` | Windy plugin identity and layout |
| `src/lib/sigmet/source.ts` | Fixed NOAA queries, complete paging, HTTP errors, and the two-layer load |
| `src/lib/sigmet/normalize.ts` | Layer-specific fields and the unified report model |
| `src/lib/sigmet/time.ts`, `geometry.ts`, `hazards.ts` | Explicit UTC parsing, geometry checks, and hazard aliases |
| `src/lib/sigmet/state.ts` | Active-report filtering, selection, refresh, expiry, stale snapshot, and backoff behavior |
| `src/lib/sigmet/map-layer.ts` | The Leaflet GL GeoJSON layer, focus, and cleanup |
| `src/lib/sigmet/hit-test.ts` | Point-in-polygon matching, overlap cycling, and antimeridian handling for map clicks |
| `src/lib/sigmet/map-style.ts` | Hazard colors, selection emphasis, feature conversion, and bounds |
| `src/lib/sigmet/format.ts` | UTC, remaining-time, and category-count formatting |
| `tests/` | Offline tests and checked-in source-response examples |

Report identity is derived from the source layer and the complete source message, not from the transient record number. A refresh can therefore keep a selection for the same report even if NOAA reorders its response.

## Tests and scope

The offline suite covers timestamp parsing, both source field sets, hazard aliases, geometry rejection, duplicate removal, paging, partial-response rejection, rate-limit hints, stable identity, validity boundaries, selection and filtering, refresh failures, the ten-minute stale limit, retry delays, timeout cancellation, late responses, map presentation and bounds, point-in-polygon matching, polygon holes, antimeridian handling, and cycling through overlapping reports.

## Limitations and safe use

- **Use with caution for aviation planning.** SIGMETs are time-critical aviation safety information. This plugin is not an authoritative flight briefing and can be delayed, incomplete, or unavailable; verify reports with official aviation weather services before making flight-planning, navigation, dispatch, or operational decisions.
- The plugin depends on a third-party public map service. Availability, update latency, coverage, and field shape are controlled by NOAA and can change without notice.
- The source can return empty, stale, inconsistent, or temporarily unavailable data. The plugin reports these conditions but cannot repair them.
- Only the International and CONUS SIGMET layers are shown. AIRMETs and other advisories are outside scope and are not merged into this layer.
- Altitude, movement, wind-change, and severity strings retain the meaning of their source fields. The plugin does not infer missing values or convert units. The CONUS layer does not provide a FIR identifier, issuer, or series; its rows identify the area as `CONUS`.
- Validity is evaluated against the device clock. A significantly incorrect client clock will shift what is considered active.
- Clipboard access is optional and controlled by the browser. The complete report remains selectable if copying is unavailable.

**Disclaimer:** This plugin is provided "as is" without warranties of accuracy, completeness, or availability; users are responsible for verifying official aviation weather information.

## License and attribution

[ISC license](LICENSE). NOAA/NWS source data and services retain their own terms and attribution requirements. SIGMET reports are shown as received from NOAA/NWS Aviation Weather Center; the hazard grouping, colors, and interface are this plugin's presentation, not NOAA forecasts.

# CHANGELOG

See [CHANGELOG](CHANGELOG.md).
