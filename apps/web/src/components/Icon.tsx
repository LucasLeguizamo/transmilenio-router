const PATHS = {
	walk: "M13 4.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM9 21l2.5-6.5L9.5 11l1-4.5 3 1.5 1.5 3 3 1M14 21l-1.5-5-2-2M10.5 6.5 7 8.5 6.5 12",
	swap: "M8 4v15m0 0-4-4m4 4 4-4M16 20V5m0 0-4 4m4-4 4 4",
	locate: "M12 2v4m0 12v4M2 12h4m12 0h4M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z",
	clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5l3 2",
	down: "m6 9 6 6 6-6",
	share: "M12 15V3m0 0L8 7m4-4 4 4M5 12v8h14v-8",
	alert: "M12 3 2 20h20L12 3Zm0 7v4m0 3v.01",
	station: "M4 20V9l8-5 8 5v11M4 13h16M9 20v-7m6 7v-7",
	stop: "M7 22V3h10v8H7",
	poi: "M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21Zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
	neighborhood: "M3 20V11l5-4 5 4v9M13 20V6l4-3 4 3v14M2 20h20M8 20v-4",
	address: "M5 21V4m0 1h13l-3 4 3 4H5",
	point: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-7a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
} as const;

export function Icon({ name }: { name: keyof typeof PATHS }) {
	return (
		<svg className="icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
			<path d={PATHS[name]} />
		</svg>
	);
}
