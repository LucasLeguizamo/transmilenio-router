"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import type { Place, TripPlan } from "transmilenio";
import { optionKey, rides, tripHref } from "@/lib/format";
import type { PageQuery } from "@/lib/schema";
import { Icon } from "./Icon";
import { PlaceField, type End } from "./PlaceField";
import { Stage } from "./Stage";
import { Trip } from "./Trip";
import { useLive } from "./useLive";

interface Props {
	query: PageQuery;
	plan: TripPlan | null;
	error: string | null;
	today: string;
	now: string;
}

const EXAMPLES = [
	["San Felipe", "Centro Comercial Santa Fe"],
	["Portal Suba", "Universidad Nacional"],
	["Calle 170", "Museo del Oro"],
];

const MINE = "Tu ubicación";
/** Notices of the core that this page already tells in a better place: the question about the place and the line with the time of the data. */
const SHOWN = /puede ser varios lugares|^No hay datos en vivo/;
const NO_LIVE: never[] = [];

export function Planner({ query, plan: serverPlan, error: serverError, today, now }: Props) {
	const router = useRouter();
	const form = useRef<HTMLFormElement>(null);
	const [pending, startTransition] = useTransition();
	const [from, setFrom] = useState<End>({ text: query.de, id: query.o });
	const [to, setTo] = useState<End>({ text: query.a, id: query.d });
	/** Route by route, not by position: new live times can change the order. */
	const [chosen, setChosen] = useState("");
	const [locating, setLocating] = useState(false);
	const [editing, setEditing] = useState(false);
	const [note, setNote] = useState("");
	/** A trip that uses the rider's position. It is asked by POST and never reaches the URL. */
	const [mine, setMine] = useState<{ plan: TripPlan | null; error: string | null; body: object } | null>(null);

	// A new trip in the URL (search, link, back button) resets the form without remounting the map.
	const asking = JSON.stringify(query);
	const [seen, setSeen] = useState(asking);
	if (seen !== asking) {
		setSeen(asking);
		setFrom({ text: query.de, id: query.o });
		setTo({ text: query.a, id: query.d });
		setChosen("");
		setMine(null);
		setEditing(false);
	}

	const plan = mine ? mine.plan : serverPlan;
	const error = mine ? mine.error : serverError;
	const selected = Math.max(0, plan?.options.findIndex((o) => optionKey(o) === chosen) ?? 0);
	const option = plan?.options[selected];
	const legs = useMemo(() => (option ? rides(option).filter((l) => l.live) : []), [option]);
	const live = useLive(legs);

	// The form folds after a search. Take the keyboard and the screen reader to the answer.
	const results = useRef<HTMLDivElement>(null);
	const asked = useRef(false);
	useEffect(() => {
		if (!asked.current) return;
		asked.current = false;
		results.current?.focus({ preventScroll: true });
	}, [plan, error]);
	const lines = useMemo(() => option?.legs.map((l) => (l.type === "ride" ? { color: l.color, geometry: l.geometry, stops: l.stops } : { geometry: l.geometry })) ?? [], [option]);

	/** Plans with the places in the request body, for the time in the form. */
	function planPrivately(origin: string, destination: string) {
		const data = new FormData(form.current ?? undefined);
		const timed = data.get("salida") === "hora";
		setChosen("");
		askPrivately({ origin, destination, ...(timed && { date: data.get("fecha") || undefined, time: data.get("hora") || undefined }) });
	}
	const askPrivately = (body: object) =>
		startTransition(async () => {
			let next: typeof mine;
			try {
				const res = await fetch("/api/v1/trips", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
				const answer = await res.json();
				next = res.ok ? { plan: answer, error: null, body } : { plan: null, error: answer.error.message, body };
			} catch {
				next = { plan: null, error: "No hay conexión. Revisa tu internet y vuelve a buscar.", body };
			}
			setMine(next);
			setEditing(false);
		});
	/** Asks again with the buses of this moment. Never on its own: the rider may be on the way to the bus on the screen. */
	const refresh = () => (mine ? askPrivately(mine.body) : startTransition(() => router.refresh()));

	function submit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		asked.current = true;
		if ([from, to].some((end) => end.text === MINE && end.id)) return planPrivately(from.id || from.text, to.id || to.text);
		const data = new FormData(e.currentTarget);
		if (data.get("salida") !== "hora") for (const k of ["salida", "fecha", "hora"]) data.delete(k);
		const params = new URLSearchParams([...data].filter((d): d is [string, string] => typeof d[1] === "string" && d[1] !== ""));
		setMine(null);
		startTransition(() => router.push(`/?${params}`, { scroll: false }));
	}

	function locate() {
		setNote("");
		setLocating(true);
		navigator.geolocation.getCurrentPosition(
			({ coords }) => {
				setLocating(false);
				setFrom({ text: MINE, id: `point:${coords.latitude.toFixed(5)},${coords.longitude.toFixed(5)}` });
			},
			() => {
				setLocating(false);
				setNote("No pudimos leer tu ubicación. Dale permiso al navegador o escribe de dónde sales.");
			},
			{ enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
		);
	}

	async function share() {
		const url = location.href;
		if (navigator.share) return void navigator.share({ title: document.title, url }).catch(() => {});
		await navigator.clipboard.writeText(url);
		setNote("Enlace copiado.");
	}

	const meant = (end: "origin" | "destination", places: Place[]) =>
		plan && places.length > 0 && (
			<div className="meant">
				<p>
					{end === "origin" ? "Desde" : "Hasta"}, <strong>¿quisiste decir…?</strong>
				</p>
				<ul>
					{places.slice(0, 6).map((p) => {
						const when = query.salida === "hora" ? { date: plan.date, time: plan.time } : undefined;
						const href = end === "origin" ? tripHref(p, plan.destination, when) : tripHref(plan.origin, p, when);
						const className = "choice";
						const text = (
							<>
								<strong>{p.name}</strong>
								<small>{p.detail}</small>
							</>
						);
						// With the rider's position in play there is no link to follow: pick the place and ask again in private.
						return (
							<li key={p.id}>
								{mine ? (
									<button
										type="button"
										className={className}
										onClick={() => {
											(end === "origin" ? setFrom : setTo)({ text: p.name, id: p.id });
											if (end === "origin") planPrivately(p.id, to.id || to.text);
											else planPrivately(from.id || from.text, p.id);
										}}
									>
										{text}
									</button>
								) : (
									<Link className={className} href={href} prefetch={false}>
										{text}
									</Link>
								)}
							</li>
						);
					})}
				</ul>
			</div>
		);

	return (
		<Stage lines={lines} from={plan?.origin} to={plan?.destination} vehicles={live?.vehicles ?? NO_LIVE}>
			<section className="sign">
				<h1>
					<Link href="/">¿Qué bus me sirve?</Link>
				</h1>
				<details
					className="search"
					open={!plan || editing}
					onToggle={(e) => {
						if (!plan || e.currentTarget.open === editing) return;
						setEditing(e.currentTarget.open);
						if (e.currentTarget.open) form.current?.querySelector("input")?.focus();
					}}
				>
				<summary>
					<span className="trip-ends">
						<span>
							<span className="sr">Viaje de </span>
							{plan?.origin.name}
							<small>{plan?.origin.detail}</small>
						</span>
						<span>
							<span className="sr"> a </span>
							{plan?.destination.name}
							<small>{plan?.destination.detail}</small>
						</span>
					</span>
					<span className="change">Cambiar</span>
				</summary>
				<form ref={form} action="/" method="get" onSubmit={submit}>
					<div className="ends">
						<PlaceField
							label="Desde"
							name="de"
							idName="o"
							placeholder="Barrio, estación o dirección"
							value={from}
							onChange={setFrom}
							action={
								<button type="button" className="locate" onClick={locate} disabled={locating}>
									<Icon name="locate" />
									{locating ? "Buscando…" : "Usar mi ubicación"}
								</button>
							}
						/>
						<PlaceField label="Hasta" name="a" idName="d" placeholder="¿A dónde vas?" value={to} onChange={setTo} />
						<button
							type="button"
							className="swap"
							aria-label="Intercambiar origen y destino"
							onClick={() => {
								setFrom(to);
								setTo(from);
							}}
						>
							<Icon name="swap" />
						</button>
					</div>
					<fieldset className="when-field">
						<legend className="sr">¿Cuándo sales?</legend>
						<label className="tab">
							<input type="radio" name="salida" value="ahora" defaultChecked={query.salida === "ahora"} />
							<span>Salir ahora</span>
						</label>
						<label className="tab">
							<input type="radio" name="salida" value="hora" defaultChecked={query.salida === "hora"} />
							<span>Elegir hora</span>
						</label>
						<div className="when-inputs">
							<input type="date" name="fecha" aria-label="Fecha de salida" defaultValue={query.fecha ?? today} min={today} />
							<input type="time" name="hora" aria-label="Hora de salida" defaultValue={query.hora ?? now} />
						</div>
					</fieldset>
					<button type="submit" className="go" disabled={pending}>
						{pending ? "Buscando…" : "Buscar bus"}
					</button>
				</form>
				</details>
				<p className="note" role="status">
					{note}
				</p>
			</section>

			<div ref={results} tabIndex={-1} className={`results${pending ? " results-pending" : ""}`} aria-busy={pending}>
				{error && (
					<div className="empty" role="alert">
						<h2>No pudimos armar el viaje</h2>
						<p>{error}</p>
					</div>
				)}
				{plan && (
					<section aria-label="Opciones de viaje">
						{meant("origin", plan.originAlternatives)}
						{meant("destination", plan.destinationAlternatives)}
						{plan.notices.filter((n) => !SHOWN.test(n)).map((n) => (
							<p className="notice" key={n}>
								<Icon name="alert" />
								{n}
							</p>
						))}
						<Trip plan={plan} selected={selected} onSelect={(i) => setChosen(optionKey(plan.options[i]))} live={live} />
						{legs.length > 0 && (
							<button type="button" className="quiet js" onClick={refresh} disabled={pending}>
								<Icon name="clock" />
								{pending ? "Actualizando…" : "Actualizar con los buses de ahora"}
							</button>
						)}
						{!mine && (
							<button type="button" className="quiet js" onClick={share}>
								<Icon name="share" />
								Compartir este viaje
							</button>
						)}
					</section>
				)}
				{!plan && !error && (
					<section className="examples">
						<h2>Prueba con un viaje</h2>
						<ul>
							{EXAMPLES.map(([a, b]) => (
								<li key={a}>
									<Link href={`/?${new URLSearchParams({ de: a, a: b })}`} prefetch={false}>
										<span>{a}</span>
										<span>{b}</span>
									</Link>
								</li>
							))}
						</ul>
						<p>
							<Link href="/mapa">Ver el mapa de rutas y estaciones</Link>
						</p>
					</section>
				)}
			</div>
			<Footer />
		</Stage>
	);
}

export function Footer() {
	return (
		<footer className="foot">
			<p>
				Proyecto independiente. No es un sitio oficial de TransMilenio.
			</p>
			<p>
				Horarios y buses:{" "}
				<a href="https://datosabiertos-transmilenio.hub.arcgis.com/" rel="noreferrer">
					TransMilenio S.A.
				</a>{" "}
				(CC BY-SA 4.0). Lugares y mapa: ©{" "}
				<a href="https://www.openstreetmap.org/copyright" rel="noreferrer">
					OpenStreetMap
				</a>{" "}
				(ODbL).
			</p>
			<nav aria-label="Más">
				<Link href="/mapa">Mapa</Link>
				<Link href="/rutas">Rutas</Link>
				<Link href="/estaciones">Estaciones</Link>
				<Link href="/agentes">Para agentes</Link>
				<a href="https://github.com/LucasLeguizamo/transmilenio-router" rel="noreferrer">
					Código
				</a>
			</nav>
		</footer>
	);
}
