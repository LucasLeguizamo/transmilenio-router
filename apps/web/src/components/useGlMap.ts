"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { AttributionControl, Map as GlMap, NavigationControl, setWorkerUrl } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import type { LonLat } from "transmilenio";

setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);

const STYLE = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };
const LOCALE = {
	"NavigationControl.ZoomIn": "Acercar",
	"NavigationControl.ZoomOut": "Alejar",
	"AttributionControl.ToggleAttribution": "Fuentes del mapa",
	"Map.Title": "Mapa",
	"Popup.Close": "Cerrar",
};
const BOGOTA: LonLat = [-74.085, 4.66];

/** An empty map of Bogotá in `box`, in the light or dark style of the device. `map` is null until the style loads. */
export function useGlMap() {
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
	return { box, map, broken };
}
