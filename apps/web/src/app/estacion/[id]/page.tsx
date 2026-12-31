import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { Board } from "@/components/Board";
import { breadcrumbs, JsonLd } from "@/components/JsonLd";
import { Footer } from "@/components/Planner";
import { Stage } from "@/components/Stage";
import { Plate } from "@/components/signs";
import { tm } from "@/lib/core";
import { googleMapsPlace, routeHref, stopHref, stopId, stopPlace } from "@/lib/format";
import { publicError } from "@/lib/http";
import { pageMeta, siteUrl } from "@/lib/site";

const load = cache(async (param: string) => {
	const id = stopId(decodeURIComponent(param));
	try {
		const data = await tm.arrivals(stopPlace({ id }), { limit: 20 });
		const { alerts } = await tm.alerts({ stop: stopPlace(data.stop) }).catch(() => ({ alerts: [] }));
		// A platform of a station has its own page for the rider, but search engines get the page of the station.
		const { stations } = await tm.network();
		const own = stations.find((s) => s.id === stopPlace(data.stop));
		const station = own ?? (data.stop.car ? stations.find((s) => s.name === data.stop.name) : undefined);
		return { ...data, station, canonical: stopHref(station ? { ...station, id: stopId(station.id) } : data.stop), alerts: alerts.slice(0, 5) };
	} catch (e) {
		if (publicError(e).code === "unavailable") throw e;
		notFound();
	}
});

export async function generateMetadata({ params }: PageProps<"/estacion/[id]">): Promise<Metadata> {
	const { stop, station, canonical, routes } = await load((await params).id);
	const name = station ? `Estación ${stop.name}`.replace("Estación Portal", "Portal") : `Paradero ${stop.name}${stop.code ? ` (${stop.code})` : ""}`;
	const codes = [...new Set(routes.map((r) => r.route))];
	const list = codes.slice(0, 8).join(", ") + (codes.length > 8 ? ` y ${codes.length - 8} más` : "");
	return pageMeta(canonical, `${name}: rutas y próximos buses en vivo`, `${codes.length ? `Rutas que paran en ${stop.name}: ${list}. ` : ""}Mira qué buses pasan ahora por ${stop.name}, en Bogotá, y en cuántos minutos llegan.`);
}

export default async function StopPage({ params }: PageProps<"/estacion/[id]">) {
	const { id } = await params;
	const { stop, station, canonical, arrivals, routes, realtime, notice, alerts } = await load(id);
	if (`/estacion/${decodeURIComponent(id)}` !== decodeURIComponent(stopHref(stop))) permanentRedirect(stopHref(stop));
	const site = await siteUrl();
	return (
		<Stage lines={[]} to={stop} vehicles={[]}>
			<header className="sign">
				<JsonLd data={breadcrumbs([["Inicio", site], ["Estaciones", `${site}/estaciones`], [stop.name, site + canonical]])} />
				<JsonLd data={{ "@type": station ? "BusStation" : "BusStop", name: stop.name, url: site + canonical, geo: { "@type": "GeoCoordinates", latitude: stop.lat, longitude: stop.lon }, address: { "@type": "PostalAddress", addressLocality: "Bogotá", addressCountry: "CO" } }} />
				<nav className="trail" aria-label="Dónde estás">
					<Link href="/">Buscar un viaje</Link>
					<Link href="/estaciones">Estaciones</Link>
				</nav>
				<h1>{stop.name}</h1>
				<p>
					<Link href={`/?${new URLSearchParams({ de: stop.name, o: stopPlace(stop) })}`} prefetch={false}>
						Salir de aquí
					</Link>{" "}
					<Link href={`/?${new URLSearchParams({ a: stop.name, d: stopPlace(stop) })}`} prefetch={false}>
						Llegar aquí
					</Link>{" "}
					<a href={googleMapsPlace(stop)} target="_blank" rel="noreferrer">
						Google Maps
					</a>
				</p>
			</header>
			<div className="results">
				{alerts.map((a) => (
					<details className="alert" key={a.id}>
						<summary>{a.title}</summary>
						<p>{a.text}</p>
					</details>
				))}
				<Board stopId={stop.id} initial={{ arrivals, realtime, notice }} />
				{routes.length > 0 && (
					<section className="stop-routes">
						<h2>Rutas que paran aquí</h2>
						<ul className="index">
							{routes.map((r) => (
								<li key={`${r.route}-${r.headsign}`}>
									<Link href={routeHref(r.route)} prefetch={false}>
										<Plate code={r.route} color={r.color} />
										<span>{r.headsign}</span>
									</Link>
								</li>
							))}
						</ul>
					</section>
				)}
			</div>
			<Footer />
		</Stage>
	);
}
