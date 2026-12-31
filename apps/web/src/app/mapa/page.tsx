import type { Metadata } from "next";
import Link from "next/link";
import { MapExplorer } from "@/components/MapExplorer";
import { Footer } from "@/components/Planner";
import { tm } from "@/lib/core";
import { LAYERS, parseMap } from "@/lib/map";
import { pageMeta, siteUrl } from "@/lib/site";

export const metadata: Metadata = pageMeta("/mapa", "Mapa de rutas y estaciones de TransMilenio y SITP", "Mapa interactivo de Bogotá con las rutas de TransMilenio, SITP, alimentadores y TransMiCable, sus estaciones y paraderos, y los buses en vivo. Prende y apaga cada capa.");

export default async function MapPage({ searchParams }: PageProps<"/mapa">) {
	const { routes, stations } = await tm.network();
	const areas = [...new Set(stations.flatMap((s) => s.detail.split(" · ")[1] ?? []))].sort((a, b) => a.localeCompare(b, "es"));
	const count = (id: string) => routes.filter((r) => LAYERS.find((l) => l.id === id)?.systems?.includes(r.system)).length;
	return (
		<MapExplorer
			site={await siteUrl()}
			initial={parseMap(await searchParams, routes.map((r) => r.route), areas)}
			routes={routes.map(({ route, name, color }) => ({ route, name, color })).sort((a, b) => a.route.localeCompare(b.route, "es", { numeric: true }))}
			areas={areas}
			counts={{ trunk: count("trunk"), zonal: count("zonal"), feeder: count("feeder") }}
			head={
				<header className="sign">
					<nav className="trail" aria-label="Dónde estás">
						<Link href="/">Buscar un viaje</Link>
						<Link href="/rutas">Rutas</Link>
						<Link href="/estaciones">Estaciones</Link>
					</nav>
					<h1>Mapa de rutas y estaciones</h1>
				</header>
			}
			foot={<Footer />}
		/>
	);
}
