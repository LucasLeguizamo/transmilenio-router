"use client";

import { useMemo, useState } from "react";
import type { Freshness, LonLat, StopRef, Vehicle } from "transmilenio";
import { googleMapsRoute, stopHref } from "@/lib/format";
import { Stage } from "./Stage";
import { DataTime } from "./signs";
import { usePoll } from "./useLive";

interface Props {
	/** Ids of every direction, joined by commas. */
	routeIds: string;
	color: string;
	directions: { headsign: string; stops: StopRef[]; geometry: LonLat[] }[];
	realtime: Freshness;
	vehicles: Vehicle[];
	head: React.ReactNode;
	foot: React.ReactNode;
}

type Fleet = { vehicles: Vehicle[]; realtime: Freshness };

export function RouteLive({ routeIds, color, directions, head, foot, ...initial }: Props) {
	const [way, setWay] = useState(0);
	const fleet =
		usePoll<Fleet>(
			routeIds,
			async (signal) => {
				const res = await fetch(`/api/v1/vehicles?${new URLSearchParams({ routes: routeIds })}`, { signal });
				if (!res.ok) throw new Error(String(res.status));
				return res.json() as Promise<Fleet>;
			},
			{ vehicles: [], realtime: { status: "unavailable" } },
		)?.data ?? initial;
	const lines = useMemo(() => directions.slice(way, way + 1).map((d) => ({ color, geometry: d.geometry, stops: d.stops })), [directions, way, color]);
	const count = fleet.vehicles.length;
	return (
		<Stage lines={lines} vehicles={fleet.vehicles}>
			{head}
			<div className="results">
				<DataTime realtime={fleet.realtime} />
				{fleet.realtime.status !== "unavailable" && (
					<p>
						<strong>{count === 1 ? "1 bus" : `${count} buses`}</strong> de esta ruta en la calle ahora.
					</p>
				)}
				{directions.map((d, i) => (
					<details key={d.headsign + i} className="way" name="sentido" open={i === way} onToggle={(e) => e.currentTarget.open && setWay(i)}>
						<summary>
							<h2>Hacia {d.headsign}</h2>
							<span className="muted">{d.stops.length} paradas</span>
						</summary>
						{!d.stops[0]?.id.startsWith("cable_") && (
							<p>
								<a href={googleMapsRoute(d.stops)} target="_blank" rel="noreferrer">
									Ver en Google Maps
								</a>{" "}
								<small className="muted">recorrido aproximado</small>
							</p>
						)}
						<ol className="route-stops">
							{d.stops.map((s, k) => (
								<li key={`${s.id}-${k}`}>
									<a href={stopHref(s)}>{s.name}</a>
								</li>
							))}
						</ol>
					</details>
				))}
			</div>
			{foot}
		</Stage>
	);
}
