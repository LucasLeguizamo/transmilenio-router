import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/components/Planner";
import { tm } from "@/lib/core";
import { stopHref, stopId } from "@/lib/format";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta("/estaciones", "Todas las estaciones de TransMilenio y TransMiCable", "Lista de estaciones y portales de TransMilenio y TransMiCable en Bogotá, por localidad. Abre una para ver sus rutas y los próximos buses en vivo.");

export default async function Stations() {
	const { stations } = await tm.network();
	const areas = Map.groupBy(stations.toSorted((a, b) => a.name.localeCompare(b.name, "es", { numeric: true })), (s) => s.detail.split(" · ")[1] ?? "Otras");
	return (
		<>
			<header className="sign agents-top">
				<Link className="back" href="/">
					Buscar un viaje
				</Link>
				<h1>Todas las estaciones</h1>
				<p>Abre una estación para ver sus rutas y los próximos buses.</p>
			</header>
			<main className="agents">
				{[...areas].sort(([a], [b]) => a.localeCompare(b, "es")).map(([area, list]) => (
					<section key={area}>
						<h2>{area}</h2>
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
