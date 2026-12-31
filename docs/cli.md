# Command line

`npx transmilenio <command>`, or `tm <command>` after `npm install -g transmilenio`.

| Command | Options |
|---|---|
| `ruta "<origen>" "<destino>"` | `--fecha AAAA-MM-DD`, `--hora HH:MM`, `--opcion N` (show another option in detail), `--transbordos 0-3`, `--troncal` (stations only), `--sin-en-vivo` (schedules only), `--json --resumen` (compact itinerary) |
| `llegadas "<estación>"` | `--ruta CÓDIGO`, `--limite N`, `--watch` |
| `buses <ruta>` | `--watch` |
| `recorrido <ruta>` | ordered stops and representative directions (variants may serve additional stops) |
| `alertas` | `--ruta CÓDIGO`, `--paradero TEXTO` |
| `lugares "<texto>"` | `--limite 1-20` |
| `mcp` | none |

A place is a neighborhood, station, stop, stop code (`002A00`), landmark, address (`"Calle 76 con Carrera 20"`, `"Cra 7 # 72-41"`), `lat,lon`, or an id printed by `lugares`. If a name fits several places, the answer lists the others with their ids.

## Scripts

- `--json` prints the objects of [`contract.ts`](../packages/transmilenio/src/contract.ts). With `--watch` it prints one JSON document per line.
- Add `--resumen` to `ruta --json` for the same compact itinerary as MCP, without geometry or intermediate stops.
- Answers go to stdout, problems to stderr. With `--json`, command errors are JSON objects with `code` and `message`.
- Exit codes: `0` answered; `1` not found, or the live data could not be read; `2` wrong command line or value, such as an impossible date.
- Colors turn off in a pipe or with `NO_COLOR`. `FORCE_COLOR=3` turns on 24-bit color in a pipe.
- `DEBUG=1` prints the stack of an unexpected error.

```bash
tm llegadas "Avenida Chile" --ruta B16 --json | jq '.arrivals[] | select(.basis == "live") | .min'
```
