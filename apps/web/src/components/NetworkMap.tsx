"use client";

import { LngLatBounds, Popup, type AddLayerObject, type ExpressionSpecification, type FilterSpecification, type GeoJSONSource, type Map as GlMap, type MapMouseEvent } from "maplibre-gl";
import { useEffect, useRef } from "react";
import type { LonLat, Vehicle } from "transmilenio";
import { routeHref, routePaint } from "@/lib/format";
import type { LayerId, MapData, MapSource, Point, Shape } from "@/lib/map";
import { useGlMap } from "./useGlMap";

interface Props {
	data: Partial<Record<MapSource, MapData>>;
	on: LayerId[];
	area: string;
	picked: MapData | null;
	buses: Vehicle[];
}

const EMPTY: MapData = { type: "FeatureCollection", features: [] };
type Json = Parameters<GeoJSONSource["setData"]>[0];
const FONT = ["Noto Sans Regular"];
const line = ["==", ["geometry-type"], "LineString"] as FilterSpecification;
const grow = (far: number, near: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 10, far, 15, near];
const inGroup = (group: string, area: string) => ["all", ["==", ["get", "group"], group], ...(area ? [["==", ["get", "area"], area]] : [])] as unknown as FilterSpecification;

type Spec = { switch: LayerId | "picked"; layer: AddLayerObject & { source: string } };

/** From the bottom to the top. */
function specs(area: string): Spec[] {
	const dark = matchMedia("(prefers-color-scheme: dark)").matches;
	const [paper, ink] = dark ? ["#000000", "#ededed"] : ["#ffffff", "#171717"];
	const route = (id: "zonal" | "feeder" | "trunk" | "cable", far: number, near: number): Spec => ({
		switch: id,
		layer: { id, type: "line", source: id, filter: line, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": grow(far, near), "line-opacity": id === "zonal" ? 0.7 : 1 } },
	});
	const dots = (sw: Spec["switch"], id: string, source: string, group: string, radius: [number, number], extra: object = {}): Spec => ({
		switch: sw,
		layer: { id, type: "circle", source, filter: inGroup(group, sw === "portals" || sw === "stations" ? area : ""), paint: { "circle-color": paper, "circle-stroke-color": ink, "circle-radius": grow(...radius), "circle-stroke-width": grow(1.5, 2.5) }, ...extra },
	});
	const names = (sw: Spec["switch"], id: string, source: string, group: string, minzoom: number): Spec => ({
		switch: sw,
		layer: {
			id, type: "symbol", source, minzoom, filter: inGroup(group, sw === "portals" || sw === "stations" ? area : ""),
			layout: { "text-field": ["get", "name"], "text-font": FONT, "text-size": 12, "text-anchor": "top", "text-offset": [0, 0.8], "text-max-width": 9 },
			paint: { "text-color": ink, "text-halo-color": paper, "text-halo-width": 1.5 },
		},
	});
	return [
		route("zonal", 0.8, 3),
		route("feeder", 1.2, 4),
		route("trunk", 2.5, 6),
		route("cable", 3, 6),
		{ switch: "picked", layer: { id: "picked-case", type: "line", source: "picked", filter: line, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": paper, "line-width": grow(6, 11) } } },
		{ switch: "picked", layer: { id: "picked", type: "line", source: "picked", filter: line, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": grow(3.5, 7) } } },
		{
			// Many routes share a color: the code on the line tells them apart.
			switch: "picked",
			layer: {
				id: "picked-codes", type: "symbol", source: "picked", filter: line,
				layout: { "symbol-placement": "line", "symbol-spacing": 220, "text-field": ["get", "route"], "text-font": FONT, "text-size": 13, "text-rotation-alignment": "viewport", "text-padding": 6 },
				paint: { "text-color": ["get", "ink"], "text-halo-color": ["get", "color"], "text-halo-width": 4 },
			},
		},
		{ switch: "stops", layer: { id: "stops", type: "circle", source: "stops", minzoom: 12.5, paint: { "circle-color": paper, "circle-stroke-color": "#0a4a9c", "circle-radius": ["interpolate", ["linear"], ["zoom"], 12.5, 1.5, 16, 5], "circle-stroke-width": 1.5 } } },
		{ switch: "picked", layer: { id: "picked-stops", type: "circle", source: "picked", minzoom: 11.5, filter: inGroup("picked", ""), paint: { "circle-color": paper, "circle-stroke-color": ["get", "color"], "circle-radius": ["interpolate", ["linear"], ["zoom"], 11.5, 1.5, 16, 5], "circle-stroke-width": 2 } } },
		dots("cable", "cable-stations", "cable", "cable", [3, 7]),
		dots("stations", "stations", "stations", "station", [2, 6]),
		dots("portals", "portals", "stations", "portal", [5, 9]),
		names("stations", "station-names", "stations", "station", 13),
		names("cable", "cable-names", "cable", "cable", 13),
		names("portals", "portal-names", "stations", "portal", 10),
		{ switch: "buses", layer: { id: "buses", type: "circle", source: "buses", paint: { "circle-color": ["get", "color"], "circle-stroke-color": "#ffffff", "circle-radius": grow(3.5, 8), "circle-stroke-width": 1.5 } } },
		{
			switch: "buses",
			layer: {
				id: "bus-codes", type: "symbol", source: "buses", minzoom: 12.5,
				layout: { "text-field": ["get", "route"], "text-font": FONT, "text-size": 12, "text-anchor": "left", "text-offset": [0.9, 0] },
				paint: { "text-color": ink, "text-halo-color": paper, "text-halo-width": 2 },
			},
		},
	];
}

const busData = (buses: Vehicle[]) => ({
	type: "FeatureCollection" as const,
	features: buses.map((v) => ({ type: "Feature" as const, properties: { route: v.route, headsign: v.headsign ?? "", color: routePaint(v.color).bg }, geometry: { type: "Point" as const, coordinates: [v.lon, v.lat] } })),
});

function link(href: string, text: string, color?: string) {
	const a = document.createElement("a");
	a.href = href;
	a.textContent = text;
	if (color) {
		const { bg, ink } = routePaint(color);
		a.className = "plate";
		a.style.background = bg;
		a.style.color = ink;
	}
	return a;
}
function text(tag: "p" | "b", content: string) {
	const el = document.createElement(tag);
	el.textContent = content;
	return el;
}

const SHOWN = 12;
/** What is under the finger: a bus, or a stop, or every route of that street. Feed names go in as text, never as HTML. */
function describe(map: GlMap, e: MapMouseEvent): HTMLElement | null {
	const { x, y } = e.point;
	const layers = specs("").map((s) => s.layer.id).filter((id) => map.getLayer(id) && !id.includes("names") && !id.includes("codes") && !id.includes("case"));
	const hits = map.queryRenderedFeatures([[x - 8, y - 8], [x + 8, y + 8]], { layers });
	const box = document.createElement("div");
	const bus = hits.find((h) => h.layer.id === "buses");
	if (bus) {
		const { route, headsign, color } = bus.properties as { route: string; headsign: string; color: string };
		box.append(link(routeHref(route), route, color), text("p", headsign ? `Bus hacia ${headsign}` : "Bus en la calle"));
		return box;
	}
	const stop = hits.find((h) => h.geometry.type === "Point");
	if (stop) {
		const p = stop.properties as Point["properties"];
		box.append(text("b", p.name));
		if (p.detail) box.append(text("p", p.detail));
		box.append(link(p.href, "Ver rutas y próximos buses"));
		return box;
	}
	const routes = [...new Map(hits.map((h) => h.properties as Shape["properties"]).map((p) => [p.route, p])).values()].sort((a, b) => a.route.localeCompare(b.route, "es", { numeric: true }));
	if (!routes.length) return null;
	box.append(text("b", routes.length === 1 ? "Ruta que pasa por aquí" : `${routes.length} rutas pasan por aquí`));
	const plates = document.createElement("div");
	plates.className = "popup-routes";
	plates.append(...routes.slice(0, SHOWN).map((r) => link(routeHref(r.route), r.route, r.color)));
	box.append(plates);
	if (routes.length > SHOWN) box.append(text("p", `y ${routes.length - SHOWN} más. Acércate para ver menos.`));
	return box;
}

export default function NetworkMap({ data, on, area, picked, buses }: Props) {
	const { box, map, broken } = useGlMap();
	const sent = useRef(new Map<string, object>());

	useEffect(() => {
		if (!map) return;
		const draw = () => {
			const sources: Record<string, object | null | undefined> = { ...data, picked: picked ?? EMPTY, buses: busData(buses) };
			const list = specs(area);
			for (const [id, value] of Object.entries(sources)) {
				if (!value) continue;
				const source = map.getSource<GeoJSONSource>(id);
				if (!source) map.addSource(id, { type: "geojson", data: value as Json });
				else if (sent.current.get(id) !== value) source.setData(value as Json);
				sent.current.set(id, value);
			}
			list.forEach(({ switch: sw, layer }, i) => {
				if (!map.getSource(layer.source)) return;
				// A layer that arrives late goes under the ones drawn above it.
				if (!map.getLayer(layer.id)) map.addLayer(layer, list.slice(i + 1).find((s) => map.getLayer(s.layer.id))?.layer.id);
				else if ("filter" in layer && layer.filter) map.setFilter(layer.id, layer.filter as FilterSpecification);
				map.setLayoutProperty(layer.id, "visibility", sw === "picked" || on.includes(sw) ? "visible" : "none");
			});
		};
		draw();
		map.on("style.load", draw);
		return () => void map.off("style.load", draw);
	}, [map, data, on, area, picked, buses]);

	useEffect(() => {
		if (!map) return;
		// On a phone the sheet covers the lower part of the map.
		map.setPadding({ top: 0, left: 0, right: 0, bottom: innerWidth >= 800 ? 0 : map.getContainer().clientHeight * 0.45 });
		let popup: Popup | undefined;
		const open = (e: MapMouseEvent) => {
			popup?.remove();
			const content = describe(map, e);
			if (content) popup = new Popup({ maxWidth: "17rem", className: "popup" }).setLngLat(e.lngLat).setDOMContent(content).addTo(map);
		};
		const close = (e: KeyboardEvent) => void (e.key === "Escape" && popup?.remove());
		map.on("click", open);
		document.addEventListener("keydown", close);
		return () => {
			popup?.remove();
			map.off("click", open);
			document.removeEventListener("keydown", close);
		};
	}, [map]);

	useEffect(() => {
		if (!map) return;
		const points: LonLat[] = picked
			? picked.features.flatMap((f) => (f.geometry.type === "LineString" ? f.geometry.coordinates : []))
			: area
				? (data.stations?.features ?? []).flatMap((f) => (f.geometry.type === "Point" && (f.properties as Point["properties"]).area === area ? [f.geometry.coordinates] : []))
				: [];
		if (!points.length) return;
		const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
		map.fitBounds(points.reduce((b, p) => b.extend(p), new LngLatBounds(points[0], points[0])), { padding: innerWidth >= 800 ? 80 : 40, maxZoom: 14, duration: calm ? 0 : 700 });
	}, [map, picked, area, data.stations]);

	return (
		<>
			<div ref={box} className="map-canvas" />
			{broken && <p className="map-note">Tu navegador no puede mostrar el mapa. Todas las rutas y estaciones están en las listas.</p>}
		</>
	);
}
