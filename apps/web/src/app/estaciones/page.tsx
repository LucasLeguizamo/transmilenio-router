import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/components/Planner";
import { tm } from "@/lib/core";
import { stopHref, stopId } from "@/lib/format";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta("/estaciones", "Todas las estaciones de TransMilenio y TransMiCable", "Lista de estaciones y portales de TransMilenio y TransMiCable en Bogotá, por localidad. Abre una para ver sus rutas y los próximos buses en vivo.");

export default async function Stations() {
	const { stations } = await tm.network();
	const areas = Map.groupBy(stations.toSorted((a, b) => a.name.localeCompare(b.name, "es", { numeric: true })), (s) => (s.id.startsWith("stop:cable_") ? "TransMiCable" : /^Portal /.test(s.name) ? "Portales" : (s.detail.split(" · ")[1] ?? "Otras")));
	const FIRST = ["TransMiCable", "Portales"];
	return (
		<>
			<header className="sign agents-top">
				<nav className="trail" aria-label="Dónde estás">
					<Link href="/">Buscar un viaje</Link>
					<Link href="/mapa">Mapa</Link>
				</nav>
				<h1>Todas las estaciones</h1>
				<p>Abre una estación para ver sus rutas y los próximos buses.</p>
			</header>
			<main className="agents">
				{[...areas].sort(([a], [b]) => FIRST.indexOf(b) - FIRST.indexOf(a) || a.localeCompare(b, "es")).map(([area, list]) => (
					<section key={area}>
						<h2>{FIRST.includes(area) ? area : `Estaciones en ${area}`}</h2>
						<ul className="index">
							{list.map((s) => (
								<li key={s.id}>
									<Link href={stopHref({ ...s, id: stopId(s.id) })} prefetch={false}>
										{s.name}
									</Link>
								</li>
							))}
						</ul>
					</section>
				))}
			</main>
			<div className="agents">
				<Footer />
			</div>
		</>
	);
}
