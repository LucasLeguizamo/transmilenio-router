# Search engines

| Page | Address | In the sitemap |
|---|---|---|
| Home | `/` | yes |
| Every route, every station | `/rutas`, `/estaciones` | yes |
| Map | `/mapa`: every view of it is the same page | yes |
| A route | `/ruta/b11`: the code on the bus, in lowercase | yes |
| A station | `/estacion/calle-72-9122`: name and stop id | yes |
| A street stop | `/estacion/br-el-ensueno-55389` | no, but every one is linked from its routes |
| A trip | `/?de=…&a=…` | no, `noindex`: trips are endless and personal |

- **One address per page.** Ids, capital letters and old names redirect (308). The platform of a station points to the station with `canonical`.
- **Write metadata with `pageMeta`** (`src/lib/site.ts`). A page that sets `openGraph` by hand loses the shared picture.
- **Text without live data.** Routes list their stops and stops list their routes in the HTML, so a page has content when no bus runs.
- **Structured data:** `WebSite`, `BreadcrumbList`, `BusStation` and `BusStop`, with `JsonLd`.
- **Do not prerender pages.** The scripts need the nonce of each request.

After a deploy, add the domain to Google Search Console and Bing Webmaster Tools and send `/sitemap.xml`.
