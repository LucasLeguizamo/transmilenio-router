import type { Metadata } from "next";
import Link from "next/link";
import type { System } from "transmilenio";
import { Footer } from "@/components/Planner";
import { Plate } from "@/components/signs";
import { tm } from "@/lib/core";
import { routeHref } from "@/lib/format";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta("/rutas", "Todas las rutas de TransMilenio y SITP", "Lista de rutas de TransMilenio, alimentadores, SITP y TransMiCable en Bogotá. Abre una para ver sus paradas y dónde van los buses ahora.");

const GROUPS: [title: string, systems: System[]][] = [
	["TransMilenio", ["trunk", "dual"]],
	["TransMiCable", ["cable"]],
	["Alimentadores", ["feeder"]],
	["SITP", ["zonal"]],
];

export default async function Routes() {
	const { routes } = await tm.network();
	const sorted = routes.toSorted((a, b) => a.route.localeCompare(b.route, "es", { numeric: true }));
	return (
		<>
			<header className="sign agents-top">
				<nav className="trail" aria-label="Dónde estás">
					<Link href="/">Buscar un viaje</Link>
					<Link href="/mapa">Mapa</Link>
				</nav>
				<h1>Todas las rutas</h1>
				<p>Abre una ruta para ver sus paradas y dónde van los buses ahora.</p>
			</header>
			<main className="agents">
				{GROUPS.map(([title, systems]) => (
					<section key={title}>
						<h2>{title}</h2>
						<ul className="index">
							{sorted
								.filter((r) => systems.includes(r.system))
								.map((r) => (
									<li key={r.route}>
										<Link href={routeHref(r.route)} prefetch={false}>
											<Plate code={r.route} color={r.color} />
											<span>{r.name}</span>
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
