# Contributing

Thank you for helping riders in Bogotá. Issues and pull requests are welcome in English or Spanish. By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Set up

You need Node 22 or later (24 to run the tests, see `.nvmrc`) and pnpm. No API key.

```bash
git clone https://github.com/LucasLeguizamo/transmilenio-router
cd transmilenio-router
pnpm install
pnpm dev                                              # web on http://localhost:3000
node packages/transmilenio/dist/cli.js ruta "Suba" "Portal Usme"
```

`pnpm install` also builds the core into `packages/transmilenio/dist`, which the web app and the CLI use. After you change the core, run `pnpm --filter transmilenio build`.

To try your own MCP server in Claude Code: `claude mcp add tm-dev -- node "$PWD/packages/transmilenio/dist/cli.js" mcp`.

## Where things are

| Path | What |
|---|---|
| `packages/transmilenio` | Engine, live data, places, CLI and MCP server. [How it works](docs/engine.md) |
| `apps/web` | Site, JSON API and hosted MCP. No transit logic here. [Design](docs/ui-guidelines.md) |
| `packages/transmilenio/src/contract.ts` | The types every surface shares |
| `packages/transmilenio/data` | Generated data: rebuild it, do not edit it |

[AGENTS.md](AGENTS.md) has the project rules, for people and for coding agents.

## A wrong place or trip

This is the most useful report. Tell us what you typed, what you expected and the output of the same request with `--json`. A fix comes with a test: places go in `test/places.test.ts` with their real coordinates, and trips in `test/trip.test.ts` with a fixed date.

## Pull requests

1. One topic per pull request, from a branch of `main`.
2. Run `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
3. Tests never use the network. Take a small recording or build a feed with `test/helpers.ts`.
4. Contract changes only add, and update every surface.
5. Use [conventional commits](https://www.conventionalcommits.org) and say how you tested it. Add a screenshot if it can be seen.

Code, commits and docs are in English. Text for riders is in Colombian Spanish.

Your code is licensed under MIT. Do not add data from Croma or from any source that forbids redistribution.
