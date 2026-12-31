import type { Arrival, Freshness } from "transmilenio";
import { clockAt, routePaint } from "@/lib/format";
import { Icon } from "./Icon";

/** The route plate, as painted on the bus. */
export function Plate({ code, color, big }: { code: string; color: string; big?: boolean }) {
	const { bg, ink } = routePaint(color);
	return (
		<span className={big ? "plate plate-big" : "plate"} style={{ background: bg, color: ink }}>
			{code}
		</span>
	);
}

const minutes = (min: number) => (min < 1 ? "Ya" : `${Math.round(min)} min`);

/** Live times are green, in Geist Pixel, like the display on the front of the bus. Scheduled times are plain text, and say so. */
export function NextBuses({ arrivals, realtime }: { arrivals: Arrival[]; realtime: Freshness }) {
	const live = arrivals.filter((a) => a.basis === "live").slice(0, 3);
	const scheduled = arrivals.filter((a) => a.basis === "scheduled").slice(0, live.length ? 1 : 3);
	if (!live.length && !scheduled.length) return null;
	return (
		<div className="next">
			{live.length > 0 && (
				<p className={realtime.status === "live" ? "led" : "led led-old"}>
					<span className="sr">En vivo, próximos buses: </span>
					{live.map((a) => (
						<span key={a.at + (a.vehicleId ?? "")} className="led-time">
							{minutes(a.min)}
							<span className="sr">. </span>
						</span>
					))}
				</p>
			)}
			{scheduled.length > 0 && (
				<p className="printed">
					<Icon name="clock" />
					<span>
						{scheduled.map((a) => clockAt(a.at)).join(" · ")} <span className="muted">según horario</span>
					</span>
				</p>
			)}
		</div>
	);
}

export function DataTime({ realtime }: { realtime: Freshness }) {
	const at = realtime.at ? clockAt(realtime.at) : "";
	if (realtime.status === "live") return <p className="data-time data-live">En vivo{at && `, datos de las ${at}`}</p>;
	if (realtime.status === "stale") return <p className="data-time">Los datos en vivo están atrasados{at && `: son de las ${at}`}. Tómalos como referencia.</p>;
	return <p className="data-time">Ahora no hay datos en vivo. Ves los horarios programados.</p>;
}
