/**
 * Shared contract between the core, the CLI, the MCP server and the web app.
 * Every surface renders these same objects. Times are Bogotá local time ("HH:MM"),
 * instants are ISO 8601 with offset, coordinates are WGS84 degrees.
 */
export type System = "trunk" | "feeder" | "dual" | "zonal" | "cable";
export type LonLat = [lon: number, lat: number];

export interface Place {
	/** Stable id: "stop:<gtfs id>", "poi:<osm id>", "addr:<text>" or "point:<lat>,<lon>". */
	id: string;
	name: string;
	/** Second line that tells two similar places apart, e.g. "Centro comercial · Calle 185, Suba". */
	detail: string;
	kind: "station" | "stop" | "poi" | "neighborhood" | "address" | "point";
	lat: number;
	lon: number;
}

export interface StopRef {
	id: string;
	name: string;
	code?: string;
	/** Station car and door, when boarding at a trunk station. */
	car?: string;
	door?: string;
	lat: number;
	lon: number;
}

export interface WalkLeg {
	type: "walk";
	from: string;
	to: string;
	min: number;
	meters: number;
	transfer?: boolean;
	geometry: LonLat[];
}

export interface RideLeg {
	type: "ride";
	routeId: string;
	/** Code printed on the bus, e.g. "B16". */
	route: string;
	routeName: string;
	system: System;
	color: string;
	headsign: string;
	board: StopRef;
	alight: StopRef;
	departs: string;
	arrives: string;
	/** "live" when the times of this ride come from the position of its bus, "scheduled" when they come from the timetable. */
	basis: "live" | "scheduled";
	min: number;
	waitMin: number;
	/** Every stop from boarding to alighting, both included. */
	stops: StopRef[];
	geometry: LonLat[];
	/** Next live buses of this route at the boarding stop that the rider can still catch. Absent if realtime was not requested. */
	live?: Arrival[];
	alerts?: Alert[];
}

export type Leg = WalkLeg | RideLeg;

export interface TripOption {
	id: string;
	label: "recommended" | "fastest" | "fewest_transfers" | "least_walking" | "alternative";
	recommended: boolean;
	/** Set when the trip leaves on a later day than the plan asked for: there was no more service. */
	date?: string;
	departs: string;
	arrives: string;
	/** "live" when at least one ride is timed by its live bus. */
	basis: "live" | "scheduled";
	durationMin: number;
	transfers: number;
	walkMin: number;
	waitMin: number;
	legs: Leg[];
}

export interface TripPlan {
	origin: Place;
	destination: Place;
	/** Other readings of an ambiguous input. Show them: a wrong place gives a wrong trip. */
	originAlternatives: Place[];
	destinationAlternatives: Place[];
	date: string;
	time: string;
	options: TripOption[];
	/** Rider-facing notes in Spanish. */
	notices: string[];
	realtime: Freshness;
	/** GTFS file the schedule comes from. */
	feed: string;
	attribution: string[];
}

export interface TripRequest {
	origin: string;
	destination: string;
	date?: string;
	time?: string;
	/** Default true when the trip leaves within 90 minutes. */
	live?: boolean;
	maxTransfers?: number;
	trunkOnly?: boolean;
}

export interface Freshness {
	status: "live" | "stale" | "unavailable";
	/** Timestamp in the feed header. */
	at?: string;
	source?: "transmilenio" | "croma";
}

export interface Arrival {
	routeId: string;
	route: string;
	system: System;
	color: string;
	headsign: string;
	at: string;
	min: number;
	basis: "live" | "scheduled";
	delayMin?: number;
	vehicleId?: string;
}

export interface Vehicle {
	id: string;
	routeId: string;
	route: string;
	system: System;
	color: string;
	headsign?: string;
	lat: number;
	lon: number;
	bearing?: number;
	speedKmh?: number;
	at: string;
	nextStopId?: string;
}

export interface Alert {
	id: string;
	title: string;
	text: string;
	routes: string[];
	stopIds: string[];
	effect?: string;
	until?: string;
}

export interface Transmilenio {
	searchPlaces(query: string, limit?: number): Promise<Place[]>;
	planTrip(req: TripRequest): Promise<TripPlan>;
	/** `routes` are all that stop here, running now or not. `alternatives` are other stops with a similar name. `notice` warns about an estimated timetable. */
	arrivals(stop: string, opts?: { route?: string; limit?: number }): Promise<{ stop: StopRef; arrivals: Arrival[]; routes: StopRoute[]; realtime: Freshness; alternatives: Place[]; notice?: string }>;
	vehicles(filter?: { route?: string; bbox?: [w: number, s: number, e: number, n: number]; near?: { lat: number; lon: number; radiusM: number } }): Promise<{ vehicles: Vehicle[]; realtime: Freshness }>;
	alerts(filter?: { route?: string; stop?: string }): Promise<{ alerts: Alert[]; realtime: Freshness }>;
	route(code: string): Promise<{ routeId: string; route: string; name: string; system: System; color: string; directions: { routeId: string; headsign: string; stops: StopRef[]; geometry: LonLat[] }[] }>;
	/** Every station and route, for indexes and sitemaps. */
	network(): Promise<{ stations: Place[]; routes: RouteSummary[]; feed: string }>;
}

export interface StopRoute {
	routeId: string;
	/** Code on the sign of the bus. */
	route: string;
	system: System;
	color: string;
	headsign: string;
}

export interface RouteSummary {
	routeId: string;
	route: string;
	name: string;
	system: System;
	color: string;
}
