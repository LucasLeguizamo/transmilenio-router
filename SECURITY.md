# Security

Report a vulnerability in private with [GitHub's form](https://github.com/LucasLeguizamo/transmilenio-router/security/advisories/new). Please do not open a public issue. Fixes go to the latest version.

## What is in scope

The `transmilenio` package (library, CLI, MCP server and its views) and `apps/web`. Of most interest:

- Text from a feed, OpenStreetMap or a rider that runs as code in a page, a view or a terminal.
- A request that uses unbounded time or memory.
- A rider's location that ends up stored, logged or sent to a third party.

Problems in the TransMilenio feeds, Croma, OpenFreeMap or an AI client belong to their owners.

## If you host it

- There are no accounts and every endpoint is public and read-only. Add a rate limit at the edge: see [docs/deployment.md](docs/deployment.md).
- `CROMA_API_KEY` is the only secret, and it is optional. Set it on the server, never in the repository.
- A `GET` trip carries its places in the URL, so your access logs will have them. The site sends the rider's GPS position by `POST` for that reason.
