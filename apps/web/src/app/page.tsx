import type { Metadata } from "next";
import type { TripPlan } from "transmilenio";
import { JsonLd } from "@/components/JsonLd";
import { Planner } from "@/components/Planner";
import { tm } from "@/lib/core";
import { today } from "@/lib/format";
import { publicError } from "@/lib/http";
import { parsePage } from "@/lib/schema";
import { SITE, siteUrl } from "@/lib/site";

export async function generateMetadata({ searchParams }: PageProps<"/">): Promise<Metadata> {
	const q = parsePage(await searchParams);
	if (!q.de || !q.a) return { alternates: { canonical: "/" } };
	const title = `De ${q.de} a ${q.a} en TransMilenio y SITP`;
	const description = `Qué bus tomar de ${q.de} a ${q.a}, a qué hora salir y dónde vienen los buses ahora.`;
	// Trips are endless and personal: shareable, but kept out of search engines.
	return { title, description, robots: { index: false, follow: true }, openGraph: { title, description } };
}

export default async function Home({ searchParams }: PageProps<"/">) {
	const query = parsePage(await searchParams);
	let plan: TripPlan | null = null;
	let error: string | null = null;
	if (query.de && query.a) {
		try {
			plan = await tm.planTrip({
				origin: query.o || query.de,
				destination: query.d || query.a,
				...(query.salida === "hora" ? { date: query.fecha, time: query.hora } : {}),
			});
		} catch (e) {
			error = publicError(e).message;
		}
	}
	const now = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
	return (
		<>
			{!plan && <JsonLd data={{ "@type": "WebSite", name: SITE, url: await siteUrl(), inLanguage: "es-CO" }} />}
			<Planner query={query} plan={plan} error={error} today={today()} now={now} />
		</>
	);
}
