# Plan v1

"Estoy en San Felipe y quiero llegar al centro comercial Santa Fe": the same answer from an AI agent (MCP), the terminal (CLI) and the web, with live buses.

## Decisions

1. **One core, thin surfaces.** `packages/transmilenio` is the npm package: library, CLI and stdio MCP server. `apps/web` (Next.js) serves the site, the JSON API and the hosted MCP endpoint, and imports the core. The contract is `packages/transmilenio/src/contract.ts`.
2. **Schedules: the official daily GTFS** (`https://storage.googleapis.com/gtfs-estaticos/GTFS_YYYYMMDD.zip`, ~100 MB, CC-BY-SA-4.0), compiled to a compact index. The zip is never committed. Routing is RAPTOR over real timetables, ported from `bogota-al-dia` (`feat/trip-planner`: `lib/trip.mjs`, `scripts/extract-transit.ts`). It replaces the heuristic planner of PR #1.
3. **Realtime: the official GTFS Realtime feeds**, free and keyless, checked on 2026-12-30: `https://gtfs.transmilenio.gov.co/{positions,tripupdates,alerts}.pb`.
4. **Croma is an optional fallback** (`CROMA_API_KEY`), used only when the official feed is down or stale. Its live endpoints cost 10 credits per call and its terms forbid redistribution, so: hard budget, cache, and no Croma data in git.
5. **Places: a local gazetteer** built from OpenStreetMap (neighborhoods, malls, hospitals, universities, landmarks) plus GTFS stops, and Bogotá address parsing. It works offline and sends no user location to third parties. ODbL data stays in its own file with its own notice.
6. **Everything works without any API key.**

## Golden case

`San Felipe` → `Centro Comercial Santa Fe` must end at **C.C. Santafé (≈ 4.7625, -74.0460, Calle 185 with Autopista Norte)**. The old engine sent it to the Santa Fe neighborhood downtown, about 18 km away. `barrio Santa Fe` must still resolve downtown, and each reading must list the other as an alternative.

## Rider copy

Spanish for riders; English for code, API and docs, with a Spanish README as well.
