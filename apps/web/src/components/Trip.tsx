"use client";

import type { ReactNode } from "react";
import type { Arrival, Freshness, RideLeg, StopRef, TripOption, TripPlan, WalkLeg } from "transmilenio";
import { clock, day, distance, duration, LABEL, metersBetween, optionKey, rides, routePaint, stopHref, SYSTEM, today, transfers } from "@/lib/format";
import { Icon } from "./Icon";
import { DataTime, NextBuses, Plate } from "./signs";
import { legKey, type Live } from "./useLive";

/** What a leg shows now: the last poll, or what the server sent before the first one. */
function liveLeg(leg: RideLeg, plan: TripPlan, live: Live | null): { arrivals: Arrival[]; realtime: Freshness; away?: number } {
	if (!live) return { arrivals: leg.live ?? [], realtime: plan.realtime };
	const polled = live.arrivals[legKey(leg)] ?? leg.live?.filter((a) => a.basis === "scheduled") ?? [];
	// The board lists every bus: keep the ones the rider can still catch, as the plan does.
	let ready = Date.parse(`${plan.date}T${leg.departs}:00-05:00`) - (leg.waitMin + 1) * 60_000;
	if (ready < Date.now() - 12 * 3_600_000) ready += 24 * 3_600_000; // boards after midnight
	const arrivals = polled.filter((a) => Date.parse(a.at) >= ready);
	const bus = live.vehicles.find((v) => v.id === arrivals.find((a) => a.basis === "live")?.vehicleId);
	return { arrivals, realtime: live.realtime, away: bus && metersBetween(bus, leg.board) };
}

function Door({ stop }: { stop: StopRef }) {
	if (!stop.car && !stop.door) return null;
	return (
		<p className="door">
			{stop.car && (
				<span>
					Vagón <b>{stop.car}</b>
				</span>
			)}
			{stop.door && (
				<span>
					Puerta <b>{stop.door}</b>
				</span>
			)}
		</p>
	);
}

/** Where the time of a ride comes from. It is a photo of the moment of the plan: after three minutes it stops being live. */
const LIFE_MS = 3 * 60_000;
const isFresh = (plan: TripPlan) => plan.realtime.status === "live" && Date.now() - Date.parse(plan.realtime.at ?? "") < LIFE_MS;

function RideTime({ at, leg, plan }: { at: string; leg: RideLeg; plan: TripPlan }) {
	const live = leg.basis === "live" && isFresh(plan);
	return (
		<time dateTime={at} className={live ? "time-live" : undefined}>
			{clock(at)}
			<small>{live ? "en vivo" : leg.basis === "live" ? "estimado" : "según horario"}</small>
		</time>
	);
}

function Ride({ leg, plan, live }: { leg: RideLeg; plan: TripPlan; live: Live | null }) {
	const { bg } = routePaint(leg.color);
	const now = liveLeg(leg, plan, live);
	const between = leg.stops.slice(1, -1);
	const count = Math.max(1, leg.stops.length - 1);
	const summary = `${count} ${count === 1 ? "parada" : "paradas"} · ${duration(leg.min)}`;
	return (
		<li className="ride" style={{ "--route": bg } as React.CSSProperties}>
			<div className="stop-row">
				<div>
					<p className="stop-name">
						<a href={stopHref(leg.board)}>{leg.board.name}</a>
					</p>
					<p className="muted">
						{SYSTEM[leg.system]}
						{leg.board.code && leg.system !== "trunk" ? ` · paradero ${leg.board.code.replace(/_TM$/i, "")}` : ""}
					</p>
				</div>
				<RideTime at={leg.departs} leg={leg} plan={plan} />
			</div>
			<div className="take">
				<p className="take-route">
					<a href={`/ruta/${encodeURIComponent(leg.routeId)}`} aria-label={`Ruta ${leg.route}, ver recorrido`}>
						<Plate code={leg.route} color={leg.color} big />
					</a>
					<span>
						hacia <strong>{leg.headsign}</strong>
					</span>
				</p>
				<Door stop={leg.board} />
				<NextBuses {...now} />
				{now.away !== undefined && now.realtime.status === "live" && <p className="muted">El próximo viene a unos {distance(now.away)} de aquí.</p>}
				{leg.alerts?.map((a) => (
					<details className="alert" key={a.id}>
						<summary>
							<Icon name="alert" />
							{a.title}
						</summary>
						<p>{a.text}</p>
					</details>
				))}
				{between.length ? (
					<details className="stops">
						<summary>
							{summary}
							<Icon name="down" />
						</summary>
						<ol>
							{between.map((s, i) => (
								<li key={`${s.id}-${i}`}>{s.name}</li>
							))}
						</ol>
					</details>
				) : (
					<p className="muted">{summary}</p>
				)}
			</div>
			<div className="stop-row alight">
				<div>
					<p className="stop-name">
						<span className="muted">Bájate en </span>
						{leg.alight.name}
					</p>
				</div>
				<RideTime at={leg.arrives} leg={leg} plan={plan} />
			</div>
		</li>
	);
}

function Walk({ leg }: { leg: WalkLeg }) {
	return (
		<li className="walk">
			<Icon name="walk" />
			<p>
				Camina {duration(leg.min)} <span className="muted">({distance(leg.meters)})</span> hasta <strong>{leg.to}</strong>
			</p>
		</li>
	);
}

function Chain({ option }: { option: TripOption }) {
	const items: ReactNode[] = option.legs.map((l, i) =>
		l.type === "ride" ? (
			<Plate key={i} code={l.route} color={l.color} />
		) : (
			<span key={i} className="chain-walk">
				<Icon name="walk" />
				<span className="sr">caminar </span>
				{Math.round(l.min)}
				<span className="sr"> minutos</span>
			</span>
		),
	);
	return <span className="chain">{items}</span>;
}

interface Props {
	plan: TripPlan;
	selected: number;
	onSelect: (i: number) => void;
	live: Live | null;
}

export function Trip({ plan, selected, onSelect, live }: Props) {
	if (!plan.options.length)
		return (
			<div className="empty">
				<h2>No encontramos un viaje para esa hora</h2>
				<p>Prueba con otra hora o con un lugar cercano, por ejemplo una estación o un barrio vecino.</p>
			</div>
		);
	const hasLive = plan.options.some((o) => rides(o).some((l) => l.live));
	return (
		<>
			{plan.date !== today() && <p className="when">{day(plan.date)}</p>}
			{hasLive && <DataTime realtime={live?.realtime ?? plan.realtime} />}
			<ol className="trips">
				{plan.options.map((o, i) => (
					<li key={optionKey(o)}>
						{/* Native details: opens without JavaScript, and `name` keeps one open at a time. */}
						<details name="opcion" open={i === selected} onToggle={(e) => e.currentTarget.open && onSelect(i)}>
							<summary>
								<span className="trip-label">{rides(o).length ? LABEL[o.label] : "A pie"}</span>
								<span className="trip-total">{duration(o.durationMin)}</span>
								<Chain option={o} />
								<span className="trip-leave">
									{o.date && `${day(o.date)}: `}Sal a las <strong>{clock(o.departs)}</strong> y llegas a las {clock(o.arrives)}
								</span>
								<span className="muted trip-effort">
									{rides(o).length ? `${transfers(o.transfers)} · ` : ""}
									{duration(o.walkMin)} a pie
									{o.basis === "live" && (isFresh(plan) ? " · con los buses en vivo" : " · con los buses de hace un rato")}
								</span>
								<Icon name="down" />
							</summary>
							<ol className="line">
								{o.legs.map((l, k) => (l.type === "ride" ? <Ride key={k} leg={l} plan={plan} live={live} /> : <Walk key={k} leg={l} />))}
								<li className="end">
									<p className="stop-name">{plan.destination.name}</p>
									<time dateTime={o.arrives}>{clock(o.arrives)}</time>
								</li>
							</ol>
						</details>
					</li>
				))}
			</ol>
		</>
	);
}
