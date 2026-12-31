"use client";

import { useEffect, useState } from "react";
import type { Arrival, Freshness, RideLeg, Vehicle } from "transmilenio";
import { stopPlace } from "@/lib/format";

export const POLL_MS = 18_000;

export interface Live {
	/** Next buses by boarding stop and route. */
	arrivals: Record<string, Arrival[]>;
	vehicles: Vehicle[];
	realtime: Freshness;
}

export const legKey = (l: Pick<RideLeg, "routeId" | "board">) => `${l.board.id}|${l.routeId}`;

async function get<T>(path: string, params: Record<string, string>, signal: AbortSignal): Promise<T> {
	const res = await fetch(`/api/v1/${path}?${new URLSearchParams(params)}`, { signal });
	if (!res.ok) throw new Error(String(res.status));
	return res.json() as Promise<T>;
}

/** Null before the first answer. `current` is false while the data belongs to a previous key. Polls while the tab is visible. When a poll fails nothing old is passed off as live. */
export function usePoll<T>(key: string, load: (signal: AbortSignal) => Promise<T>, failed: T): { data: T; current: boolean } | null {
	const [state, setState] = useState<{ key: string; data: T } | null>(null);
	useEffect(() => {
		if (!key) return;
		const abort = new AbortController();
		let timer: ReturnType<typeof setTimeout> | undefined;
		const tick = async () => {
			clearTimeout(timer);
			if (document.hidden) return;
			const data = await load(abort.signal).catch(() => failed);
			if (abort.signal.aborted) return;
			setState({ key, data });
			timer = setTimeout(tick, POLL_MS);
		};
		void tick();
		document.addEventListener("visibilitychange", tick);
		return () => {
			abort.abort();
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", tick);
		};
		// `load` and `failed` are fully described by `key`.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [key]);
	return state && { data: state.data, current: state.key === key };
}

const DOWN: Live = { arrivals: {}, vehicles: [], realtime: { status: "unavailable" } };

/** Live state of the rides of one option. Pass no legs to stay quiet (trips for another time). */
export function useLive(legs: RideLeg[]): Live | null {
	const polled = usePoll<Live>(
		legs.map(legKey).join(","),
		async (signal) => {
			const [fleet, ...boards] = await Promise.all([
				get<{ vehicles: Vehicle[]; realtime: Freshness }>("vehicles", { routes: [...new Set(legs.map((l) => l.routeId))].join(",") }, signal),
				...legs.map((l) => get<{ arrivals: Arrival[] }>("arrivals", { stop: stopPlace(l.board), route: l.routeId, limit: "4" }, signal)),
			]);
			return { ...fleet, arrivals: Object.fromEntries(legs.map((l, i) => [legKey(l), boards[i].arrivals])) };
		},
		DOWN,
	);
	// Right after a switch the last poll was about other stops, and what the server sent is old by now.
	return polled && (polled.current ? polled.data : { ...polled.data, arrivals: {} });
}
