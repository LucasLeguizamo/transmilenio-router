import assert from "node:assert/strict";
import { test } from "node:test";
import { metersBetween } from "../src/geo.ts";
import { createTransmilenio } from "../src/index.ts";
import { Network } from "../src/network.ts";
import { Places } from "../src/places.ts";

const places = new Places(Network.load());
const MALL = [4.7625, -74.046] as const;
const DOWNTOWN = [4.6105, -74.0815] as const;
const away = (p: { lat: number; lon: number }, [lat, lon]: readonly [number, number]) => metersBetween([p.lon, p.lat], [lon, lat]);

test("golden case: the Santa Fe mall is up north, the neighborhood is downtown, and each names the other", () => {
	for (const text of ["Centro Comercial Santa Fe", "centro comercial santafé", "cc Santa Fe", "C.C. Santafé", "CENTRO COMERCIAL SANTAFE"]) {
		const { place, alternatives } = places.resolve(text);
		assert.ok(away(place, MALL) < 400, `${text} -> ${place.name} ${place.detail}`);
		assert.ok(alternatives.some((p) => away(p, DOWNTOWN) < 2500), `${text} must offer downtown`);
	}
	const { place, alternatives } = places.resolve("barrio Santa Fe");
	assert.ok(away(place, DOWNTOWN) < 2500, `${place.name} ${place.detail}`);
	assert.ok(alternatives.some((p) => away(p, MALL) < 400), "barrio Santa Fe must offer the mall");
});

// Coordinates known independently of our data. The margin covers the size of the place.
const KNOWN: [query: string, lat: number, lon: number, meters: number][] = [
	["Aeropuerto El Dorado", 4.6976, -74.1407, 900], ["Universidad Nacional", 4.6382, -74.084, 900], ["Unicentro", 4.702, -74.0415, 400],
	["Centro Andino", 4.6668, -74.053, 300], ["Gran Estación", 4.6478, -74.1013, 400], ["Titán Plaza", 4.6947, -74.0863, 400],
	["Plaza de las Américas", 4.619, -74.1355, 500], ["Parque Simón Bolívar", 4.658, -74.0937, 900], ["Monserrate", 4.6057, -74.0555, 900],
	["Museo del Oro", 4.6019, -74.072, 300], ["Estadio El Campín", 4.6459, -74.0775, 300], ["Movistar Arena", 4.6489, -74.0774, 300],
	["Corferias", 4.6299, -74.0899, 500], ["Universidad de los Andes", 4.6014, -74.0661, 500], ["Universidad Javeriana", 4.6285, -74.0646, 500],
	["Hospital San Ignacio", 4.6283, -74.064, 300], ["Portal Norte", 4.7546, -74.0461, 500], ["Plaza de Bolívar", 4.5981, -74.076, 300],
	["Parque de la 93", 4.6768, -74.0484, 300], ["Fundación Santa Fe", 4.6953, -74.0332, 400], ["Terminal Salitre", 4.6537, -74.1155, 600],
	["Calle 76 con Carrera 20", 4.6675, -74.0615, 400], ["Cra 7 # 72-41", 4.6565, -74.0563, 300], ["Avenida Carrera 68 con Calle 13", 4.6355, -74.119, 900],
];
for (const [query, lat, lon, meters] of KNOWN)
	test(`${query} is where it really is`, () => {
		const { place } = places.resolve(query);
		const off = Math.round(away(place, [lat, lon]));
		assert.ok(off <= meters, `${place.name} (${place.detail}) is ${off} m away`);
	});

test("typos, accents and case do not matter", () => {
	for (const [typo, name] of [["portal nrote", "Portal Norte"], ["UNICENTRO", "Unicentro"], ["gran estacion", "Gran Estación"]])
		assert.match(places.resolve(typo).place.name, new RegExp(name, "i"), typo);
});

test("coordinates and ids are places too", () => {
	assert.equal(places.resolve("4.6668, -74.053").place.kind, "point");
	const mall = places.resolve("cc Santa Fe").place;
	assert.deepEqual(places.resolve(mall.id).place, mall);
	assert.throws(() => places.resolve("40.4, -3.7"), { name: "TripError" });
});

test("unknown, empty and huge texts end fast with a clear error", () => {
	const start = performance.now();
	for (const text of ["zzqqxx", "", "   ", `${"a".repeat(50_000)}!`, "\u0000\u202e", "!!!", "¿?"]) assert.throws(() => places.resolve(text), { name: "TripError" }, text.slice(0, 20));
	places.resolve("calle ".repeat(5000));
	assert.ok(performance.now() - start < 1500);
});

test("search respects its limit", async () => {
	const tm = createTransmilenio();
	assert.equal((await tm.searchPlaces("santa", 3)).length, 3);
	assert.ok((await tm.searchPlaces("santa", 9999)).length <= 20);
});

test("corners missing from the map are placed by their neighbors, and \"Sur\" is never the only answer", () => {
	const corners: [query: string, lat: number, lon: number][] = [
		["Avenida Caracas con calle 63", 4.6494, -74.0655], ["Av Caracas con calle 45", 4.6325, -74.0676], ["Carrera 14 # 63-20", 4.6496, -74.065],
		["NQS con calle 26", 4.6275, -74.081], ["Av 68 con calle 26", 4.6563, -74.1045], ["la septima con 72", 4.6548, -74.0555], ["Autonorte con 127", 4.7085, -74.0535],
		["Carrera 7 con calle 114", 4.6925, -74.0335], ["Boyaca con calle 47", 4.6685, -74.1095], ["Primero de mayo con Boyaca", 4.6195, -74.1405], ["Av 26 con 68", 4.6563, -74.1045],
		["Carrera 14 con Calle 63 Sur", 4.5345, -74.1201], ["Carrera 14 con Calle 75 Sur", 4.5146, -74.1161], ["Caracas con calle 86 sur", 4.5064, -74.1143], ["Av Caracas con calle 56 sur", 4.5439, -74.1206], ["Avenida las Americas con Boyaca", 4.6303, -74.1365],
		["Américas con Ciudad de Cali", 4.6402, -74.1564], ["Ciudad de Cali con Américas", 4.6402, -74.1564], ["Suba con Boyacá", 4.7213, -74.0748], ["Avenida Suba con Avenida Ciudad de Cali", 4.7466, -74.0963], ["Autopista Sur con Boyacá", 4.5956, -74.1673],
	];
	for (const [query, lat, lon] of corners) {
		const { place } = places.resolve(query);
		assert.ok(away(place, [lat, lon]) < 350, `${query} -> ${place.name} ${place.lat},${place.lon}`);
	}
	for (const avenue of ["caracas", "carrera 30", "av 68", "avenida boyaca"])
		for (let calle = 5; calle <= 100; calle += 5) {
			let name = "";
			try { name = places.resolve(`${avenue} con calle ${calle}`).place.name; } catch { /* not found is honest */ }
			assert.doesNotMatch(name, /Sur/, `${avenue} con calle ${calle}`);
		}
	assert.ok(places.resolve("Av 68 con 13").alternatives.some((p) => p.name === "Calle 68 con Carrera 13"), "no axis: both readings");
});

test("nicknames work, and a word that only looks similar is not a match", () => {
	for (const [nickname, lat, lon] of [["Zona Rosa", 4.6668, -74.053], ["zona T", 4.6668, -74.053], ["la nacho", 4.6382, -74.084], ["El Dorado", 4.6976, -74.1407]] as const)
		assert.ok(away(places.resolve(nickname).place, [lat, lon]) < 900, nickname);
	assert.throws(() => places.resolve("zona q"), { name: "TripError" });
	assert.equal(places.resolve("ortal norte").place.name, "Portal Norte");
});

test("every station opens by its own name, even when it reads like a corner", () => {
	for (const station of places.stations()) assert.ok(away(places.resolve(station.name).place, [station.lat, station.lon]) < 400, station.name);
});

test("no corner of the north lands in the far south", () => {
	for (let carrera = 3; carrera <= 100; carrera += 3)
		for (let calle = 30; calle <= 170; calle += 4) {
			let lat = 5;
			try { lat = places.resolve(`Carrera ${carrera} con calle ${calle}`).place.lat; } catch { /* not found is honest */ }
			assert.ok(lat > 4.585, `Carrera ${carrera} con calle ${calle}: ${lat}`);
		}
});
