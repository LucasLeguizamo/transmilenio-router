import type { TripPlan, Transmilenio } from "./contract.ts";

/** The trip without geometry or every stop: that goes only to the view, not to the model. */
export const tripSummary = (plan: TripPlan) => ({
	...plan,
	options: plan.options.map((o) => ({
		...o,
		legs: o.legs.map((leg) => {
			if (leg.type === "walk") {
				const { geometry: _, ...walk } = leg;
				return walk;
			}
			const { geometry: _, stops, ...ride } = leg;
			return { ...ride, stopCount: stops.length - 1 };
		}),
	})),
});

/** Route directions without map geometry. */
export const routeSummary = (route: Awaited<ReturnType<Transmilenio["route"]>>) => ({
	...route,
	directions: route.directions.map(({ geometry: _, ...direction }) => direction),
});
