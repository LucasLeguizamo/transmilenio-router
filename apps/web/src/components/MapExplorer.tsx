"use client";

import { lazy, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Freshness, Vehicle } from "transmilenio";
import { LAYERS, mapHref, MAX_ROUTES, type LayerId, type MapData, type MapSource, type MapView } from "@/lib/map";
import { Copy } from "./Copy";
import { Stage } from "./Stage";
import { DataTime, Plate } from "./signs";
import { usePoll } from "./useLive";

const NetworkMap = lazy(() => import("./NetworkMap"));

interface Props {
	site: string;
	initial: MapView;
	routes: { route: string; name: string; color: string }[];
	areas: string[];
	counts: Partial<Record<LayerId, number>>;
	head: ReactNode;
	foot: ReactNode;
}

type Fleet = { vehicles: Vehicle[]; realtime: Freshness };
const CITY = "-74.3,4.4,-73.95,4.88";
const load = async <T,>(path: string, signal?: AbortSignal): Promise<T> => {
	const res = await fetch(`/api/v1/${path}`, { signal });
	if (!res.ok) throw new Error(String(res.status));
	return res.json() as Promise<T>;
};

/** Every route, station and bus on one map. The address always says what is on, so it can be shared. */
export function MapExplorer({ site, initial, routes, areas, counts, head, foot }: Props) {
	const [view, setView] = useState(initial);
	const [data, setData] = useState<Partial<Record<MapSource, MapData>>>({});
	const [failed, setFailed] = useState<MapSource[]>([]);
	const [picked, setPicked] = useState<{ key: string; data: MapData | null } | null>(null);
	const [typed, setTyped] = useState("");
	const [wrong, setWrong] = useState("");
	const asked = useRef(new Set<MapSource>());

	const href = mapHref(view);
	const first = useRef(true);
	useEffect(() => {
		if (first.current) return void (first.current = false);
		window.history.replaceState(null, "", href);
	}, [href]);

	useEffect(() => {
		for (const { id, source } of LAYERS) {
			if (!source || !view.on.includes(id) || asked.current.has(source)) continue;
			asked.current.add(source);
			load<MapData>(`map?layer=${source}`).then(
				(layer) => {
					setData((d) => ({ ...d, [source]: layer }));
					setFailed((f) => f.filter((s) => s !== source));
				},
				() => {
					// Turning the switch off and on asks again.
					asked.current.delete(source);
					setFailed((f) => [...new Set([...f, source])]);
				},
			);
		}
	}, [view.on]);

	const key = view.routes.join(",");
	useEffect(() => {
		if (!key) return;
		const abort = new AbortController();
		load<MapData>(`map?${new URLSearchParams({ routes: key })}`, abort.signal).then(
			(d) => setPicked({ key, data: d }),
			() => abort.signal.aborted || setPicked({ key, data: null }),
		);
		return () => abort.abort();
	}, [key]);
	const chosen = key && picked?.key === key ? picked.data : null;

	const wantsBuses = view.on.includes("buses");
	const fleet = usePoll<Fleet>(wantsBuses ? CITY : "", (signal) => load(`vehicles?${new URLSearchParams({ bbox: CITY, limit: "2000" })}`, signal), { vehicles: [], realtime: { status: "unavailable" } })?.data;
	const buses = useMemo(() => {
		if (!wantsBuses || fleet?.realtime.status !== "live") return [];
		const systems = LAYERS.flatMap((l) => (view.on.includes(l.id) ? (l.systems ?? []) : []));
		return fleet.vehicles.filter((v) => systems.includes(v.system) || view.routes.includes(v.route));
	}, [wantsBuses, fleet, view]);

	const toggle = (id: LayerId) => setView((v) => ({ ...v, on: v.on.includes(id) ? v.on.filter((x) => x !== id) : [...v.on, id] }));
	function add(e: FormEvent) {
		e.preventDefault();
		const code = typed.trim().toLowerCase();
		const found = routes.find((r) => r.route.toLowerCase() === code)?.route;
		if (!code) return;
		if (!found) return setWrong(`No encontramos la ruta «${typed.trim()}».`);
		if (view.routes.length >= MAX_ROUTES) return setWrong(`Puedes elegir hasta ${MAX_ROUTES} rutas.`);
		setWrong("");
		setTyped("");
		if (view.routes.includes(found)) return;
		// The first choice turns the other routes off, or it would be lost among them.
		setView((v) => ({ ...v, routes: [...v.routes, found], on: v.routes.length ? v.on : v.on.filter((id) => !LAYERS.find((l) => l.id === id)?.systems) }));
	}
	const loading = LAYERS.filter((l) => l.source && view.on.includes(l.id) && !data[l.source] && !failed.includes(l.source));

	return (
		<Stage lines={[]} vehicles={[]} mapLabel="Mapa de rutas y estaciones" map={<NetworkMap data={data} on={view.on} area={view.area} picked={chosen} buses={buses} />}>
			{head}
			<div className="results js">
				{(["Rutas", "Paradas", "En vivo"] as const).map((group) => (
					<fieldset className="layers" key={group}>
						<legend>{group}</legend>
						{LAYERS.filter((l) => l.group === group).map((l) => (
							<label key={l.id}>
								<input type="checkbox" role="switch" checked={view.on.includes(l.id)} onChange={() => toggle(l.id)} />
								<span>{l.label}</span>
								{counts[l.id] !== undefined && <small>{counts[l.id]}</small>}
							</label>
						))}
						{group === "Paradas" && (
							<label className="area">
								<span>Localidad</span>
								<select value={view.area} onChange={(e) => setView((v) => ({ ...v, area: e.target.value }))}>
									<option value="">Todas</option>
									{areas.map((a) => (
										<option key={a}>{a}</option>
									))}
								</select>
							</label>
						)}
					</fieldset>
				))}
				<div role="status">
					{loading.length > 0 && <p className="muted">Cargando {loading.map((l) => l.label).join(", ")}…</p>}
					{failed.length > 0 && <p>No pudimos cargar una capa. Apágala y préndela para intentar de nuevo.</p>}
					{view.on.includes("stops") && <p className="muted">Los paraderos aparecen al acercarte.</p>}
				</div>
				{wantsBuses && fleet && (
					<>
						<DataTime realtime={fleet.realtime} />
						{fleet.realtime.status === "live" && (
							<p>
								{buses.length ? (
									<>
										<strong>{buses.length === 1 ? "1 bus" : `${buses.length} buses`}</strong> de las rutas que tienes prendidas.
									</>
								) : (
									"Ningún bus de esas rutas está reportando su posición."
								)}
							</p>
						)}
					</>
				)}
				<section className="picker">
					<h2>Arma un mapa con tus rutas</h2>
					<p>Agrega rutas de TransMilenio o SITP y comparte el link.</p>
					<form onSubmit={add}>
						<input list="route-codes" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Código de la ruta" aria-describedby="route-wrong" placeholder="B11, 291…" autoComplete="off" autoCapitalize="characters" maxLength={20} />
						<datalist id="route-codes">
							{routes.map((r) => (
								<option key={r.route} value={r.route}>
									{r.name}
								</option>
							))}
						</datalist>
						<button type="submit" className="quiet">
							Agregar
						</button>
					</form>
					<p id="route-wrong" role="alert">
						{wrong}
					</p>
					{view.routes.length > 0 && (
						<>
							<ul className="picked">
								{view.routes.map((code) => (
									<li key={code}>
										<button type="button" onClick={() => setView((v) => ({ ...v, routes: v.routes.filter((r) => r !== code) }))} aria-label={`Quitar la ruta ${code}`}>
											<Plate code={code} color={routes.find((r) => r.route === code)?.color ?? ""} />
											<span aria-hidden="true">×</span>
										</button>
									</li>
								))}
							</ul>
							<h3>Link de este mapa</h3>
							<Copy text={site + href} what="el link" />
							{picked?.key === key && !picked.data && <p>No pudimos cargar esas rutas. Quita una o intenta de nuevo.</p>}
							{chosen?.ways?.some((w) => w.google) && (
								<>
									<h3>Verlas en Google Maps</h3>
									<ul className="google">
										{chosen.ways.map(
											(w) =>
												w.google && (
													<li key={w.google}>
														<a href={w.google} target="_blank" rel="noreferrer">
															<Plate code={w.route} color={w.color} />
															<span>hacia {w.headsign}</span>
														</a>
													</li>
												),
										)}
									</ul>
									<p className="muted">Google Maps lo dibuja como un viaje en carro que pasa por algunas de las paradas: puede cambiar alguna calle. El recorrido exacto es el de este mapa.</p>
								</>
							)}
						</>
					)}
				</section>
			</div>
			{foot}
		</Stage>
	);
}
