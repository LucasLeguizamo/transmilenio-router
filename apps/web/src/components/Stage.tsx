"use client";

import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import type { MapLine } from "./TripMap";
import type { Place, Vehicle } from "transmilenio";

const TripMap = lazy(() => import("./TripMap"));

interface Props {
	lines: MapLine[];
	from?: Pick<Place, "name" | "lat" | "lon">;
	to?: Pick<Place, "name" | "lat" | "lon">;
	vehicles: Vehicle[];
	children: ReactNode;
	/** Another map in place of the one of a trip. */
	map?: ReactNode;
	mapLabel?: string;
}

/** Map plus panel. On a phone the panel is a sheet over the map: drag its handle, or just scroll. */
export function Stage({ children, map, mapLabel = "Mapa del viaje", ...trip }: Props) {
	const [ready, setReady] = useState(false);
	const [low, setLow] = useState(false);
	const [drag, setDrag] = useState<number | null>(null);
	const start = useRef<{ y: number; top: number } | null>(null);
	const sheet = useRef<HTMLElement>(null);
	const dragged = useRef(false);

	useEffect(() => {
		// The map is heavy and optional: it waits until the page has settled.
		const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 200));
		const id = idle(() => setReady(true));
		return () => (window.cancelIdleCallback ?? window.clearTimeout)(id);
	}, []);

	return (
		<div className="stage">
			<main ref={sheet} className={`panel${map ? " panel-map" : ""}${low ? " panel-low" : ""}`} style={drag === null ? undefined : { marginTop: drag, transition: "none" }}>
				<button
					type="button"
					className="handle"
					aria-label={low ? "Subir el panel" : "Bajar el panel para ver el mapa"}
					aria-expanded={!low}
					onClick={() => {
						if (dragged.current) return void (dragged.current = false);
						window.scrollTo({ top: 0 });
						setLow(!low);
					}}
					onPointerDown={(e) => {
						e.currentTarget.setPointerCapture(e.pointerId);
						dragged.current = false;
						start.current = { y: e.clientY, top: sheet.current?.getBoundingClientRect().top ?? 0 };
					}}
					onPointerMove={(e) => {
						if (!start.current) return;
						const dy = e.clientY - start.current.y;
						if (Math.abs(dy) < 6 && !dragged.current) return;
						if (!dragged.current) window.scrollTo({ top: 0 });
						dragged.current = true;
						setDrag(Math.min(window.innerHeight - 90, Math.max(0, start.current.top + dy)));
					}}
					onPointerUp={(e) => {
						if (dragged.current && start.current) setLow(e.clientY > window.innerHeight * 0.5);
						start.current = null;
						setDrag(null);
					}}
					onPointerCancel={() => {
						start.current = null;
						setDrag(null);
					}}
				>
					<span />
				</button>
				{children}
			</main>
			{/* After the panel, so the keyboard reaches the form first. */}
			<div className="map" role="region" aria-label={mapLabel}>
				{ready && (
					<Suspense fallback={null}>
						{map ?? <TripMap {...trip} />}
					</Suspense>
				)}
			</div>
		</div>
	);
}
