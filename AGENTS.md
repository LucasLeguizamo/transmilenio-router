# transmilenio-router

Trip planner for TransMilenio and SITP (Bogotá) with live buses. One core, three surfaces: MCP server, CLI and web. Read [docs/plan.md](docs/plan.md) before any design decision.

## Layout

| Path | What |
|---|---|
| `packages/transmilenio` | npm package: engine, realtime, places, CLI, MCP server. Contract: `src/contract.ts` |
| `apps/web` | Next.js: site, JSON API, hosted MCP endpoint. Imports the core, holds no transit logic |
| `docs/` | Plan and developer docs |

## Commands

`pnpm install` · `pnpm dev` · `pnpm lint` · `pnpm typecheck` · `pnpm test` · `pnpm build`

While iterating, run only the affected tests (`pnpm --filter <package> test <file>`). Run everything before a PR.

## Rules

1. **Never invent transit data.** Scheduled times are never shown as live. Say when realtime is stale or down.
2. **A wrong place gives a wrong trip.** Ambiguous places return alternatives on every surface. The golden case in `docs/plan.md` must always pass.
3. **Works with no API key.** Croma is an optional fallback: each live call costs 10 credits, and its data must never be committed. Tests use fixtures.
4. **CI never touches the network.**
5. Contract changes are additive, and every surface is updated in the same PR.
6. User locations are not stored, logged or sent to third parties.
7. Feed, geocoder and user text is untrusted: validate it at the boundary and escape it in HTML.
8. Code, commits, developer docs and the interface of the CLI (commands, options, help) and MCP (tools, fields, titles, descriptions) in English. The answers riders read, in natural Colombian Spanish.
9. Smallest code that works: platform and stdlib before dependencies.
10. Attribution stays visible: TransMilenio S.A. (CC-BY-SA-4.0), OpenStreetMap (ODbL). The project is not official and does not use TransMilenio's logo.

## Experts

In `.claude/agents/`: `routing-expert` (engine, GTFS, realtime, places), `mcp-expert` (MCP, MCP Apps, CLI), `web-expert` (design, Next.js, map), `qa-reviewer` (independent review before every PR is marked ready).

## Pull requests

One topic per PR: what changes, a mermaid diagram, how to test, with real output. Conventional commits. Maintainers merge; agents do not merge, deploy or publish.
