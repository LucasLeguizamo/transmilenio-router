import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Board } from "@/components/Board";
import { Footer } from "@/components/Planner";
import { Stage } from "@/components/Stage";
import { tm } from "@/lib/core";
import { stopHref, stopPlace } from "@/lib/format";
import { publicError } from "@/lib/http";

const load = cache(async (param: string) => {
	const id = decodeURIComponent(param).slice(0, 40);
	try {
		const data = await tm.arrivals(stopPlace({ id }), { limit: 20 });
		const { alerts } = await tm.alerts({ stop: stopPlace(data.stop) }).catch(() => ({ alerts: [] }));
		const ids = [...new Set(data.arrivals.map((a) => a.routeId))];
		const routes = await Promise.all(ids.map((id) => tm.route(id).catch(() => null)));
		return { ...data, alerts: alerts.slice(0, 5), colors: Object.fromEntries(routes.flatMap((r) => (r ? [[r.routeId, r.color]] : []))) };
	} catch (e) {
		if (publicError(e).code === "unavailable") throw e;
		notFound();
	}
});

export async function generateMetadata({ params }: PageProps<"/estacion/[id]">): Promise<Metadata> {
	const { stop } = await load((await params).id);
	const title = `${stop.name}: próximos buses en vivo`;
	const description = `Qué buses pasan ahora por ${stop.name} en Bogotá y en cuántos minutos llegan.`;
	return { title, description, alternates: { canonical: stopHref(stop) }, openGraph: { title, description } };
}

export default async function StopPage({ params }: PageProps<"/estacion/[id]">) {
	const { stop, arrivals, realtime, alerts, colors } = await load((await params).id);
	return (
		<Stage lines={[]} to={stop} vehicles={[]}>
			<header className="sign">
				<Link className="back" href="/">
					Buscar un viaje
				</Link>
				<h1>{stop.name}</h1>
				<p>
					<Link href={`/?${new URLSearchParams({ de: stop.name, o: stopPlace(stop) })}`} prefetch={false}>
						Salir de aquí
					</Link>{" "}
					<Link href={`/?${new URLSearchParams({ a: stop.name, d: stopPlace(stop) })}`} prefetch={false}>
						Llegar aquí
					</Link>
				</p>
			</header>
			<div className="results">
				{alerts.map((a) => (
					<details className="alert" key={a.id}>
						<summary>{a.title}</summary>
						<p>{a.text}</p>
					</details>
				))}
				<Board stopId={stop.id} initial={{ arrivals, realtime }} colors={colors} />
			</div>
			<Footer />
		</Stage>
	);
}
