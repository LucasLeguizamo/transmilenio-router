# Deployment

`apps/web` is a standard Next.js app (Node.js runtime). On Vercel, import the repository and set the root directory to `apps/web`.

No environment variable is required.

| Variable | Default | Use |
|---|---|---|
| `CROMA_API_KEY` | none | Optional fallback of the core when the official realtime feed is down. Costs credits |
| `VERCEL_PROJECT_PRODUCTION_URL` | set by Vercel | Public host for canonical links and the sitemap. Elsewhere, the `Host` header is used |

## Checks

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm --filter @transmilenio/web start
curl "http://localhost:3000/api/v1/trips?origin=San+Felipe&destination=Centro+Comercial+Santa+Fe"
```

## Limits

Every request has bounded input and output, but the app does not count requests per client. Add a rate limit at the edge (for example a Vercel Firewall rule on `/api/*`).

The content security policy is set per request in `src/proxy.ts`. The only third-party host the browser contacts is `tiles.openfreemap.org`, for the map.
