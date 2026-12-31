import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import type { Freshness, Vehicle } from "transmilenio";
import { Footer } from "@/components/Planner";
import { RouteLive } from "@/components/RouteLive";
import { fleet, tm } from "@/lib/core";
import { routePaint, SYSTEM } from "@/lib/format";
import { publicError } from "@/lib/http";

const load = cache(async (param: string) => {
	try {
		return await tm.route(decodeURIComponent(param).slice(0, 40));
	} catch (e) {
		if (publicError(e).code === "unavailable") throw e;
		notFound();
	}
});

export async function generateMetadata({ params }: PageProps<"/ruta/[code]">): Promise<Metadata> {
	const r = await load((await params).code);
	const title = `Ruta ${r.route}: paradas y buses en vivo`;
	const description = `Recorrido de la ruta ${r.route} (${SYSTEM[r.system]}) ${r.directions.map((d) => `hacia ${d.headsign}`).join(" y ")}: todas sus paradas y dónde van los buses ahora.`;
	return { title, description, alternates: { canonical: `/ruta/${encodeURIComponent(r.routeId)}` }, openGraph: { title, description } };
}

export default async function RoutePage({ params }: PageProps<"/ruta/[code]">) {
	const r = await load((await params).code);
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
					<Link className="back" href="/">
						Buscar un viaje
					</Link>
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
				</header>
			}
			foot={<Footer />}
		/>
	);
}
