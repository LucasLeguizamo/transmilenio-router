"use client";

import Link from "next/link";
import type { Arrival, Freshness } from "transmilenio";
import { clockAt } from "@/lib/format";
import { DataTime, Plate } from "./signs";
import { usePoll } from "./useLive";

type Data = { arrivals: Arrival[]; realtime: Freshness; notice?: string };

/** Every next bus at one stop, refreshed while the tab is visible. */
export function Board({ stopId, initial }: { stopId: string; initial: Data }) {
	const polled = usePoll<Data>(
		stopId,
		async (signal) => {
			const res = await fetch(`/api/v1/arrivals?${new URLSearchParams({ stop: `stop:${stopId}`, limit: "20" })}`, { signal });
			if (!res.ok) throw new Error(String(res.status));
			return res.json() as Promise<Data>;
		},
		{ arrivals: initial.arrivals.filter((a) => a.basis === "scheduled"), realtime: { status: "unavailable" }, notice: initial.notice },
	);
	const { arrivals, realtime, notice } = polled?.data ?? initial;
	return (
		<>
			<DataTime realtime={realtime} />
			{notice && <p>{notice}</p>}
			{arrivals.length === 0 && <p>No hay buses anunciados en este momento.</p>}
			<ul className="board">
				{arrivals.map((a) => (
					<li key={`${a.routeId}-${a.vehicleId ?? a.at}`}>
						<Link href={`/ruta/${encodeURIComponent(a.routeId)}`} prefetch={false}>
							<Plate code={a.route} color={a.color} />
							<span>{a.headsign}</span>
						</Link>
						{a.basis === "live" ? (
							<span className={realtime.status === "live" ? "led" : "led led-old"}>
								<span className="sr">en vivo: </span>
								{a.min < 1 ? "Ya" : `${Math.round(a.min)} min`}
							</span>
						) : (
							<span className="printed">
								<span>
									{clockAt(a.at)} <small>según horario</small>
								</span>
							</span>
						)}
					</li>
				))}
			</ul>
		</>
	);
}
