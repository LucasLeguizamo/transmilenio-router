export type TripErrorCode = "place_not_found" | "invalid_input" | "out_of_range" | "route_not_found";

/** A problem the rider can fix. The message is in Spanish and safe to show. */
export class TripError extends Error {
	override name = "TripError";
	readonly code: TripErrorCode;
	constructor(code: TripErrorCode, message: string) {
		super(message);
		this.code = code;
	}
}
