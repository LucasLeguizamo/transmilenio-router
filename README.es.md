# transmilenio-router

**¿Cómo llego en TransMilenio?** Viajes en TransMilenio, SITP y TransMiCable con buses en vivo, desde la web, tu terminal o tu asistente de IA. Sin llave de API.

[English](README.md) · [MCP](docs/mcp.md) · [Terminal](docs/cli.md) · [Motor](docs/engine.md) · [Cómo contribuir](CONTRIBUTING.md)

![El planeador web: viaje de San Felipe al Centro Comercial Santafé en la ruta B11, con los buses en vivo en el mapa](docs/assets/web-trip-desktop-light.jpg)

> «Estoy en San Felipe y quiero llegar al centro comercial Santa Fe»: camina 13 minutos hasta Héroes, toma el B11 en el vagón B, puerta 4 o 6, y baja en Calle 187. El próximo pasa en 20 minutos.

## Úsalo

### En tu asistente de IA

```json
{ "mcpServers": { "transmilenio": { "command": "npx", "args": ["-y", "transmilenio", "mcp"] } } }
```

En Claude Code: `claude mcp add transmilenio -- npx -y transmilenio mcp`. Después pregunta cómo llegar a cualquier lugar de Bogotá. Si tu asistente soporta MCP Apps, verás el viaje en una vista interactiva; si no, en texto claro.

<img src="docs/assets/mcp-trip.jpg" width="480" alt="La vista del viaje dentro de un asistente: tres opciones, un mapa con buses en vivo y los pasos">

### En tu terminal

```bash
npx transmilenio ruta "San Felipe" "Centro Comercial Santa Fe"
npx transmilenio llegadas "Avenida Chile" --ruta B16 --watch
```

<img src="docs/assets/cli.jpg" width="560" alt="La terminal con el mismo viaje y los próximos buses en Avenida Chile">

### En la web

```bash
git clone https://github.com/LucasLeguizamo/transmilenio-router
cd transmilenio-router && pnpm install && pnpm dev
```

Abre http://localhost:3000. El mismo servidor trae una [API JSON](http://localhost:3000/api/v1/openapi.json) y un servidor MCP en `/api/mcp`.

### En tu código

```ts
import { createTransmilenio } from "transmilenio";

const plan = await createTransmilenio().planTrip({ origin: "San Felipe", destination: "Centro Comercial Santa Fe" });
```

## Por qué puedes confiar en la respuesta

- **No inventa datos.** Siempre distingue lo que está en vivo de lo programado. Si los datos en vivo están viejos o caídos, lo dice y te muestra el horario.
- **Pregunta cuando un lugar es ambiguo.** «Santa Fe» es un barrio del centro y un centro comercial del norte. Siempre verás las otras opciones.
- **Tu viaje es privado.** Los lugares se buscan localmente y tu viaje no se guarda ni se envía a un buscador externo. En la web, el mapa carga sus imágenes de OpenFreeMap, que puede ver la zona que miras.

## Datos y licencias

| Qué | Fuente | Licencia |
|---|---|---|
| Código | Este repositorio | [MIT](LICENSE) |
| Horarios, paraderos y buses en vivo | [TransMilenio S.A.](https://datosabiertos-transmilenio.hub.arcgis.com/) | CC-BY-SA-4.0 |
| Lugares y calles | [© colaboradores de OpenStreetMap](https://www.openstreetmap.org/copyright) | ODbL 1.0 |
| Mapa de la web | [OpenFreeMap](https://openfreemap.org), © OpenMapTiles, OpenStreetMap | La de cada fuente |
| Tipografías de la web | Geist Sans, Geist Mono y Geist Pixel | OFL 1.1 |

[Croma](https://croma.run) es un respaldo opcional y de pago para las llegadas en vivo. Sus datos no están en este repositorio.

Este es un proyecto independiente, sin relación con TransMilenio S.A.
