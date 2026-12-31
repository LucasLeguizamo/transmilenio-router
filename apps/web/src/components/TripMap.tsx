"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { AttributionControl, LngLatBounds, Map as GlMap, Marker, NavigationControl, setWorkerUrl, type GeoJSONSource } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import type { LonLat, StopRef, Vehicle } from "transmilenio";
import { routePaint } from "@/lib/format";
import { POLL_MS } from "./useLive";

setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);

export interface MapLine {
	color?: string;
	geometry: LonLat[];
	stops?: StopRef[];
}

interface Props {
	lines: MapLine[];
	from?: { name: string; lat: number; lon: number };
	to?: { name: string; lat: number; lon: number };
	vehicles: Vehicle[];
}

const STYLE = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };
const LOCALE = {
	"NavigationControl.ZoomIn": "Acercar",
	"NavigationControl.ZoomOut": "Alejar",
	"AttributionControl.ToggleAttribution": "Fuentes del mapa",
	"Map.Title": "Mapa",
};
const BOGOTA: LonLat = [-74.085, 4.66];

const features = (lines: MapLine[]) => ({
	type: "FeatureCollection" as const,
	features: lines.flatMap((l) => [
		{ type: "Feature" as const, properties: { walk: !l.color, color: l.color ? routePaint(l.color).bg : "" }, geometry: { type: "LineString" as const, coordinates: l.geometry } },
		...(l.stops ?? []).map((s, i, all) => ({
			type: "Feature" as const,
			properties: { stop: true, end: i === 0 || i === all.length - 1, name: s.name, color: routePaint(l.color ?? "").bg },
			geometry: { type: "Point" as const, coordinates: [s.lon, s.lat] },
		})),
	]),
});

function pin(kind: "from" | "to", name: string) {
	const el = document.createElement("div");
	el.className = `pin pin-${kind}`;
	el.textContent = name;
	return el;
}

function busElement(v: Vehicle) {
	const el = document.createElement("div");
	el.className = "bus";
	const { bg, ink } = routePaint(v.color);
	el.style.setProperty("--bg", bg);
	el.style.setProperty("--ink", ink);
	const nose = document.createElement("i");
	const code = document.createElement("b");
	code.textContent = v.route;
	el.append(nose, code);
	return el;
}

const turn = (a: LonLat, b: LonLat) => (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI;
/** About 15 m. Less than that is GPS noise, not a direction. */
const MOVED_DEG = 0.00014;

interface Bus {
	marker: Marker;
	from: LonLat;
	to: LonLat;
	since: number;
	bearing?: number;
}

export default function TripMap({ lines, from, to, vehicles }: Props) {
	const box = useRef<HTMLDivElement>(null);
	const [map, setMap] = useState<GlMap | null>(null);
	const [broken, setBroken] = useState(false);

	useEffect(() => {
		if (!box.current) return;
		const dark = matchMedia("(prefers-color-scheme: dark)");
		let gl: GlMap;
		try {
			gl = new GlMap({ container: box.current, style: STYLE[dark.matches ? "dark" : "light"], center: BOGOTA, zoom: 11, attributionControl: false, locale: LOCALE, dragRotate: false, pitchWithRotate: false });
		} catch {
			// No WebGL. The trip is complete in the panel.
			// eslint-disable-next-line react-hooks/set-state-in-effect
			setBroken(true);
			return;
		}
		gl.touchZoomRotate.disableRotation();
		gl.addControl(new NavigationControl({ showCompass: false }), "top-right");
		const narrow = box.current.clientWidth < 800 && innerWidth < 800;
		gl.addControl(new AttributionControl({ compact: narrow }), narrow ? "top-left" : "bottom-right");
		// On a phone the notice starts folded behind its button; the footer always shows it in full.
		if (narrow) gl.once("idle", () => gl.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));
		const theme = () => gl.setStyle(STYLE[dark.matches ? "dark" : "light"]);
		dark.addEventListener("change", theme);
		gl.once("style.load", () => setMap(gl));
		return () => {
			dark.removeEventListener("change", theme);
			gl.remove();
			setMap(null);
		};
	}, []);

	useEffect(() => {
		if (!map) return;
		const draw = () => {
			const data = features(lines);
			const source = map.getSource<GeoJSONSource>("trip");
			if (source) return void source.setData(data);
			const dark = matchMedia("(prefers-color-scheme: dark)").matches;
			const paper = dark ? "#0e1622" : "#ffffff";
			map.addSource("trip", { type: "geojson", data });
			const round = { "line-cap": "round", "line-join": "round" } as const;
			map.addLayer({ id: "walk", type: "line", source: "trip", filter: ["==", ["get", "walk"], true], layout: round, paint: { "line-color": dark ? "#c3cddd" : "#33415a", "line-width": 4, "line-dasharray": [0.1, 2] } });
			map.addLayer({ id: "ride-case", type: "line", source: "trip", filter: ["==", ["get", "walk"], false], layout: round, paint: { "line-color": dark ? "#dfe7f3" : paper, "line-width": dark ? 9 : 10 } });
			map.addLayer({ id: "ride", type: "line", source: "trip", filter: ["==", ["get", "walk"], false], layout: round, paint: { "line-color": ["get", "color"], "line-width": 6 } });
			map.addLayer({
				id: "stops", type: "circle", source: "trip", filter: ["==", ["get", "stop"], true],
				paint: { "circle-color": paper, "circle-stroke-color": ["get", "color"], "circle-radius": ["case", ["get", "end"], 6, 3], "circle-stroke-width": ["case", ["get", "end"], 4, 2] },
			});
		};
		draw();
		map.on("style.load", draw);

		const pins = [from && { kind: "from" as const, at: from }, to && { kind: "to" as const, at: to }]
			.filter((p) => !!p)
			.map(({ kind, at }) => new Marker({ element: pin(kind, at.name), anchor: "bottom", offset: [0, -4] }).setLngLat([at.lon, at.lat]).addTo(map));

		const points = lines.flatMap((l) => l.geometry);
		// A station page has a place and no line.
		if (!points.length) for (const p of [from, to]) if (p) points.push([p.lon, p.lat]);
		if (points.length) {
			const bounds = points.reduce((b, p) => b.extend(p), new LngLatBounds(points[0], points[0]));
			const wide = innerWidth >= 800;
			// On a phone the sheet covers the lower part of the map.
			const hidden = wide ? 0 : map.getContainer().clientHeight * 0.6;
			const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
			map.fitBounds(bounds, { padding: wide ? 90 : { top: 72, bottom: hidden + 24, left: 64, right: 64 }, maxZoom: 15, duration: calm ? 0 : 700 });
		}
		return () => {
			map.off("style.load", draw);
			for (const p of pins) p.remove();
		};
	}, [map, lines, from, to]);

	const fleet = useRef(new Map<string, Bus>());
	useEffect(() => {
		if (!map) return;
		const buses = fleet.current;
		const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
		const now = performance.now();
		const seen = new Set(vehicles.map((v) => v.id));
		for (const [id, b] of buses) {
			if (seen.has(id)) continue;
			b.marker.remove();
			buses.delete(id);
		}
		for (const v of vehicles) {
			let bus = buses.get(v.id);
			// The feed rarely has a bearing: the arrow comes from where the bus was in the last report.
			let bearing = v.bearing;
			const to: LonLat = [v.lon, v.lat];
			if (!bus) {
				bus = { marker: new Marker({ element: busElement(v) }).setLngLat(to).addTo(map), from: to, to, since: now };
				buses.set(v.id, bus);
			} else {
				const here = bus.marker.getLngLat();
				if (Math.hypot(to[0] - bus.to[0], to[1] - bus.to[1]) > MOVED_DEG) bus.bearing = turn(bus.to, to);
				bearing ??= bus.bearing;
				Object.assign(bus, { from: [here.lng, here.lat], to, since: now });
			}
			const el = bus.marker.getElement();
			el.setAttribute("aria-label", `Bus ${v.route}${v.headsign ? ` hacia ${v.headsign}` : ""}`);
			el.style.setProperty("--turn", `${bearing ?? 0}deg`);
			el.classList.toggle("bus-still", bearing === undefined);
			if (calm) bus.marker.setLngLat(to);
		}
		if (calm) return;
		// Straight line between two reports, spread over the wait for the next one.
		let frame = 0;
		const glide = (t: number) => {
			let moving = false;
			for (const b of buses.values()) {
				const k = Math.min(1, Math.max(0, (t - b.since) / POLL_MS));
				if (k < 1) moving = true;
				if (b.from !== b.to) b.marker.setLngLat([b.from[0] + (b.to[0] - b.from[0]) * k, b.from[1] + (b.to[1] - b.from[1]) * k]);
			}
			if (moving) frame = requestAnimationFrame(glide);
		};
		frame = requestAnimationFrame(glide);
		return () => cancelAnimationFrame(frame);
	}, [map, vehicles]);
	useEffect(() => {
		const buses = fleet.current;
		return () => {
			for (const b of buses.values()) b.marker.remove();
			buses.clear();
		};
	}, [map]);

	return (
		<>
			<div ref={box} className="map-canvas" />
			{broken && <p className="map-note">Tu navegador no puede mostrar el mapa. El viaje completo está en la lista.</p>}
		</>
	);
}
