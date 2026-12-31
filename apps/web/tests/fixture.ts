/**
 * Typed stand-in for the core, shaped by its contract. Trip legs come from the official GTFS
 * (TransMilenio S.A., CC-BY-SA-4.0, GTFS_20261025). Live data here is simulated: tests only.
 */
import type { Arrival, Place, RideLeg, Transmilenio, TripOption } from "transmilenio";

export const options: TripOption[] = [
	{
		"id": "recommended",
		"label": "recommended",
		"recommended": true,
		"departs": "17:32",
		"arrives": "18:16",
		"basis": "scheduled",
		"durationMin": 44,
		"transfers": 1,
		"walkMin": 11,
		"waitMin": 5,
		"legs": [
			{
				"type": "ride",
				"basis": "scheduled",
				"routeId": "12061",
				"route": "KA334",
				"routeName": "A334 Porciuncula || K334 Fontibon Versalles",
				"system": "zonal",
				"color": "#0000ff",
				"headsign": "P. Aeropuerto E-Somos",
				"board": {
					"id": "56827",
					"name": "Br. San Felipe",
					"code": "002A00_TM",
					"lat": 4.662358,
					"lon": -74.066031
				},
				"alight": {
					"id": "56964",
					"name": "Sede Comunal 11 de Noviembre",
					"code": "095A00_TM",
					"lat": 4.666449,
					"lon": -74.071552
				},
				"departs": "17:32",
				"arrives": "17:36",
				"min": 4,
				"waitMin": 0,
				"stops": [
					{
						"id": "56827",
						"name": "Br. San Felipe",
						"code": "002A00_TM",
						"lat": 4.662358,
						"lon": -74.066031
					},
					{
						"id": "56924",
						"name": "Iglesia Siervas de María",
						"code": "051A00_TM",
						"lat": 4.664192,
						"lon": -74.068546
					},
					{
						"id": "56829",
						"name": "Br. Los Alcázares Norte",
						"code": "004A00_TM",
						"lat": 4.665505,
						"lon": -74.070266
					},
					{
						"id": "56964",
						"name": "Sede Comunal 11 de Noviembre",
						"code": "095A00_TM",
						"lat": 4.666449,
						"lon": -74.071552
					}
				],
				"geometry": [
					[
						-74.066031,
						4.662358
					],
					[
						-74.068546,
						4.664192
					],
					[
						-74.070266,
						4.665505
					],
					[
						-74.071552,
						4.666449
					]
				]
			},
			{
				"type": "walk",
				"from": "Sede Comunal 11 de Noviembre",
				"to": "Avenida Chile",
				"min": 7,
				"meters": 413,
				"transfer": true,
				"geometry": [
					[
						-74.071552,
						4.666449
					],
					[
						-74.074521,
						4.666235
					]
				]
			},
			{
				"type": "ride",
				"basis": "scheduled",
				"routeId": "13271",
				"route": "B16",
				"routeName": "Terminal",
				"system": "trunk",
				"color": "#ff0000",
				"headsign": "Terminal",
				"board": {
					"id": "7103",
					"name": "Avenida Chile",
					"code": "E003",
					"lat": 4.666235,
					"lon": -74.074521,
					"car": "B",
					"door": "4 ó 6"
				},
				"alight": {
					"id": "2001",
					"name": "Calle 187",
					"code": "Calle 187 B - 4 ó 6",
					"lat": 4.763329,
					"lon": -74.044279
				},
				"departs": "17:47",
				"arrives": "18:12",
				"min": 25,
				"waitMin": 5,
				"stops": [
					{
						"id": "7103",
						"name": "Avenida Chile",
						"code": "E003",
						"lat": 4.666235,
						"lon": -74.074521,
						"car": "B",
						"door": "4 ó 6"
					},
					{
						"id": "2204",
						"name": "Pepe Sierra - Utel Universidad",
						"code": "B093",
						"lat": 4.697922,
						"lon": -74.055294
					},
					{
						"id": "2200",
						"name": "Alcalá - Colegio S. Tomás Dominicos",
						"code": "B012",
						"lat": 4.721906,
						"lon": -74.051304
					},
					{
						"id": "2103",
						"name": "Mazurén",
						"code": "B086",
						"lat": 4.734051,
						"lon": -74.049295
					},
					{
						"id": "2101",
						"name": "Toberín",
						"code": "B113",
						"lat": 4.746413,
						"lon": -74.047195
					},
					{
						"id": "2001",
						"name": "Calle 187",
						"code": "Calle 187 B - 4 ó 6",
						"lat": 4.763329,
						"lon": -74.044279
					}
				],
				"geometry": [
					[
						-74.074521,
						4.666235
					],
					[
						-74.055294,
						4.697922
					],
					[
						-74.051304,
						4.721906
					],
					[
						-74.049295,
						4.734051
					],
					[
						-74.047195,
						4.746413
					],
					[
						-74.044279,
						4.763329
					]
				]
			},
			{
				"type": "walk",
				"from": "Calle 187",
				"to": "Centro Comercial Santafé",
				"min": 4,
				"meters": 265,
				"geometry": [
					[
						-74.044279,
						4.763329
					],
					[
						-74.046,
						4.7625
					]
				]
			}
		]
	},
	{
		"id": "fewest_transfers",
		"label": "fewest_transfers",
		"recommended": false,
		"departs": "12:04",
		"arrives": "12:47",
		"basis": "scheduled",
		"durationMin": 43,
		"transfers": 1,
		"walkMin": 11,
		"waitMin": 5,
		"legs": [
			{
				"type": "ride",
				"basis": "scheduled",
				"routeId": "11419",
				"route": "CA124",
				"routeName": "A124 Germania || C124 Bilbao",
				"system": "zonal",
				"color": "#0000ff",
				"headsign": "Br. Bilbao II Sector",
				"board": {
					"id": "56827",
					"name": "Br. San Felipe",
					"code": "002A00_TM",
					"lat": 4.662358,
					"lon": -74.066031
				},
				"alight": {
					"id": "56964",
					"name": "Sede Comunal 11 de Noviembre",
					"code": "095A00_TM",
					"lat": 4.666449,
					"lon": -74.071552
				},
				"departs": "12:04",
				"arrives": "12:08",
				"min": 4,
				"waitMin": 0,
				"stops": [
					{
						"id": "56827",
						"name": "Br. San Felipe",
						"code": "002A00_TM",
						"lat": 4.662358,
						"lon": -74.066031
					},
					{
						"id": "56924",
						"name": "Iglesia Siervas de María",
						"code": "051A00_TM",
						"lat": 4.664192,
						"lon": -74.068546
					},
					{
						"id": "56829",
						"name": "Br. Los Alcázares Norte",
						"code": "004A00_TM",
						"lat": 4.665505,
						"lon": -74.070266
					},
					{
						"id": "56964",
						"name": "Sede Comunal 11 de Noviembre",
						"code": "095A00_TM",
						"lat": 4.666449,
						"lon": -74.071552
					}
				],
				"geometry": [
					[
						-74.066031,
						4.662358
					],
					[
						-74.068546,
						4.664192
					],
					[
						-74.070266,
						4.665505
					],
					[
						-74.071552,
						4.666449
					]
				]
			},
			{
				"type": "walk",
				"from": "Sede Comunal 11 de Noviembre",
				"to": "Avenida Chile",
				"min": 7,
				"meters": 413,
				"transfer": true,
				"geometry": [
					[
						-74.071552,
						4.666449
					],
					[
						-74.074521,
						4.666235
					]
				]
			},
			{
				"type": "ride",
				"basis": "scheduled",
				"routeId": "13271",
				"route": "B16",
				"routeName": "Terminal",
				"system": "trunk",
				"color": "#ff0000",
				"headsign": "Terminal",
				"board": {
					"id": "7103",
					"name": "Avenida Chile",
					"code": "E003",
					"lat": 4.666235,
					"lon": -74.074521,
					"car": "B",
					"door": "4 ó 6"
				},
				"alight": {
					"id": "2001",
					"name": "Calle 187",
					"code": "Calle 187 B - 4 ó 6",
					"lat": 4.763329,
					"lon": -74.044279
				},
				"departs": "12:20",
				"arrives": "12:43",
				"min": 23,
				"waitMin": 5,
				"stops": [
					{
						"id": "7103",
						"name": "Avenida Chile",
						"code": "E003",
						"lat": 4.666235,
						"lon": -74.074521,
						"car": "B",
						"door": "4 ó 6"
					},
					{
						"id": "2204",
						"name": "Pepe Sierra - Utel Universidad",
						"code": "B093",
						"lat": 4.697922,
						"lon": -74.055294
					},
					{
						"id": "2200",
						"name": "Alcalá - Colegio S. Tomás Dominicos",
						"code": "B012",
						"lat": 4.721906,
						"lon": -74.051304
					},
					{
						"id": "2103",
						"name": "Mazurén",
						"code": "B086",
						"lat": 4.734051,
						"lon": -74.049295
					},
					{
						"id": "2101",
						"name": "Toberín",
						"code": "B113",
						"lat": 4.746413,
						"lon": -74.047195
					},
					{
						"id": "2001",
						"name": "Calle 187",
						"code": "Calle 187 B - 4 ó 6",
						"lat": 4.763329,
						"lon": -74.044279
					}
				],
				"geometry": [
					[
						-74.074521,
						4.666235
					],
					[
						-74.055294,
						4.697922
					],
					[
						-74.051304,
						4.721906
					],
					[
						-74.049295,
						4.734051
					],
					[
						-74.047195,
						4.746413
					],
					[
						-74.044279,
						4.763329
					]
				]
			},
			{
				"type": "walk",
				"from": "Calle 187",
				"to": "Centro Comercial Santafé",
				"min": 4,
				"meters": 265,
				"geometry": [
					[
						-74.044279,
						4.763329
					],
					[
						-74.046,
						4.7625
					]
				]
			}
		]
	}
];

export const sanFelipe: Place = { id: "poi:1", name: "San Felipe", detail: "Barrio · Barrios Unidos", kind: "neighborhood", lat: 4.6621, lon: -74.0672 };
export const santafeMall: Place = { id: "poi:2", name: "Centro Comercial Santafé", detail: "Centro comercial · Calle 185 con Autopista Norte", kind: "poi", lat: 4.7625, lon: -74.046 };
export const santaFe: Place = { id: "poi:3", name: "Santa Fe", detail: "Barrio · Los Mártires, centro", kind: "neighborhood", lat: 4.6119, lon: -74.0786 };
const calle187: Place = { id: "stop:7204", name: "Calle 187", detail: "Estación de TransMilenio", kind: "station", lat: 4.763329, lon: -74.044279 };
const places = [sanFelipe, santafeMall, santaFe, calle187];

const rides = options.flatMap((o) => o.legs.filter((l): l is RideLeg => l.type === "ride"));
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const at = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
const live = () => ({ status: "live" as const, at: at(0), source: "transmilenio" as const });

function next(leg: RideLeg): Arrival[] {
	const base = { routeId: leg.routeId, route: leg.route, system: leg.system, color: leg.color, headsign: leg.headsign };
	return [
		{ ...base, at: at(3), min: 3, basis: "live", delayMin: 1, vehicleId: `${leg.routeId}-a` },
		{ ...base, at: at(11), min: 11, basis: "live", vehicleId: `${leg.routeId}-b` },
		{ ...base, at: at(19), min: 19, basis: "scheduled" },
	];
}

export function createFixture(): Transmilenio {
	return {
		searchPlaces: async (q, limit = 8) => places.filter((p) => norm(p.name + p.detail).includes(norm(q)) || norm(q).includes(norm(p.name).slice(0, 8))).slice(0, limit),
		planTrip: async (req) => {
			const downtown = req.destination === "poi:3";
			return {
				origin: sanFelipe,
				destination: downtown ? santaFe : santafeMall,
				originAlternatives: [],
				destinationAlternatives: [downtown ? santafeMall : santaFe],
				date: "2026-10-27",
				time: "17:30",
				options: options.map((o) => ({ ...o, legs: o.legs.map((l) => (l.type === "ride" ? { ...l, live: next(l), alerts: [] } : l)) })),
				notices: [],
				realtime: live(),
				feed: "GTFS_20261025.zip",
				attribution: ["TransMilenio S.A. (CC-BY-SA-4.0)", "OpenStreetMap (ODbL)"],
			};
		},
		arrivals: async (stop, opts) => {
			const leg = rides.find((l) => `stop:${l.board.id}` === stop) ?? rides[1];
			return { alternatives: [], stop: leg.board, routes: [{ routeId: leg.routeId, route: leg.route, system: leg.system, color: leg.color, headsign: leg.headsign }], arrivals: next(leg).slice(0, opts?.limit), realtime: live() };
		},
		vehicles: async () => ({
			realtime: live(),
			vehicles: rides.slice(0, 2).flatMap((l) =>
				["a", "b"].map((k, i) => ({
					id: `${l.routeId}-${k}`, routeId: l.routeId, route: l.route, system: l.system, color: l.color, headsign: l.headsign,
					lat: l.board.lat - 0.004 * (i + 1) + ((Date.now() / 1000) % 120) * 0.00003, lon: l.board.lon - 0.002 * (i + 1), bearing: 20, at: at(0),
				})),
			),
		}),
		alerts: async () => ({ alerts: [], realtime: live() }),
		route: async (code) => {
			const l = rides.find((r) => r.route === code || r.routeId === code);
			if (!l) throw new Error("not found");
			return { routeId: l.routeId, route: l.route, name: l.routeName, system: l.system, color: l.color, directions: [{ routeId: l.routeId, headsign: l.headsign, stops: l.stops, geometry: l.geometry }] };
		},
		network: async () => ({
			stations: [calle187],
			routes: rides.map(({ routeId, route, routeName, system, color }) => ({ routeId, route, name: routeName, system, color })),
			feed: "GTFS_20261025.zip",
		}),
	};
}
