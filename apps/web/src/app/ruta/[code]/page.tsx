import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import type { Freshness, System, Vehicle } from "transmilenio";
import { breadcrumbs, JsonLd } from "@/components/JsonLd";
import { Footer } from "@/components/Planner";
import { RouteLive } from "@/components/RouteLive";
import { fleet, tm } from "@/lib/core";
import { routeHref, routePaint, SYSTEM } from "@/lib/format";
import { publicError } from "@/lib/http";
import { pageMeta, siteUrl } from "@/lib/site";

const load = cache(async (param: string) => {
	try {
		return await tm.route(decodeURIComponent(param).slice(0, 40));
	} catch (e) {
		if (publicError(e).code === "unavailable") throw e;
		notFound();
	}
});

/** How a rider names each kind of route. */
const KIND: Record<System, string> = { trunk: "de TransMilenio", dual: "de TransMilenio", feeder: "alimentadora de TransMilenio", zonal: "del SITP", cable: "" };
const title = (r: { route: string; system: System }) => (r.system === "cable" ? r.route : `Ruta ${r.route} ${KIND[r.system]}`);

export async function generateMetadata({ params }: PageProps<"/ruta/[code]">): Promise<Metadata> {
	const r = await load((await params).code);
	const ways = r.directions.slice(0, 2).map((d) => `de ${d.stops[0].name} a ${d.stops.at(-1)!.name} (${d.stops.length} paradas)`);
	return pageMeta(routeHref(r.route), `${title(r)}: paradas y buses en vivo`, `${title(r)}: recorrido ${ways.join(" y ")}. Mira todas las paradas y dónde van los buses ahora.`);
}

export default async function RoutePage({ params }: PageProps<"/ruta/[code]">) {
	const { code } = await params;
	const r = await load(code);
	const path = routeHref(r.route);
	// Ids and capital letters lead here too: one address per route.
	if (`/ruta/${encodeURIComponent(decodeURIComponent(code))}` !== path) permanentRedirect(path);
	const site = await siteUrl();
	const ids = [...new Set([r.routeId, ...r.directions.map((d) => d.routeId)])].slice(0, 6);
	const buses = await fleet(ids).catch((): { vehicles: Vehicle[]; realtime: Freshness } => ({ vehicles: [], realtime: { status: "unavailable" } }));
	const { bg, ink } = routePaint(r.color);
	return (
		<RouteLive
			routeIds={ids.join(",")}
			color={r.color}
			directions={r.directions}
			{...buses}
			head={
				<header className="sign">
					<JsonLd data={breadcrumbs([["Inicio", site], ["Rutas", `${site}/rutas`], [title(r), site + path]])} />
					<nav className="trail" aria-label="Dónde estás">
						<Link href="/">Buscar un viaje</Link>
						<Link href="/rutas">Rutas</Link>
					</nav>
					<h1 className="route-title">
						<span className="plate plate-big" style={{ background: bg, color: ink, border: "2px solid #fff" }}>
							{r.route}
						</span>
						<span>
							<span className="sr">Ruta </span>
							{r.name}
						</span>
					</h1>
					<p>{SYSTEM[r.system]}</p>
					<p>
						<Link href={`/mapa?rutas=${encodeURIComponent(r.route.toLowerCase())}`} prefetch={false}>
							Compararla en el mapa
						</Link>
					</p>
				</header>
			}
			foot={<Footer />}
		/>
	);
}
