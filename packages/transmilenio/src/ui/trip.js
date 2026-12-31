const LABELS = { recommended: "Recomendada", fastest: "Llega antes", fewest_transfers: "Menos transbordos", least_walking: "Camina menos", alternative: "Otra opción" };
let selected = 0;

const where = (s) => (s.car ? `Vagón ${s.car}, puerta ${s.door}` : s.code ? `Paradero ${s.code}` : "");
const rides = (option) => option.legs.filter((leg) => leg.type === "ride");

function render(summary, meta) {
	const plan = meta["transmilenio/plan"] ?? summary;
	const buses = meta["transmilenio/buses"] ?? [];
	selected = 0;
	const panel = h("section", { id: "panel", role: "tabpanel", tabindex: "0", "aria-labelledby": "tab-0" });
	const tabs = plan.options.map((option, i) => h("button", {
		type: "button", class: "tab", role: "tab", id: `tab-${i}`, "aria-controls": "panel", "aria-selected": String(i === 0), tabindex: i ? "-1" : "0",
		on: { click: () => select(i), keydown: (event) => {
			const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
			if (!step) return;
			event.preventDefault();
			select((i + step + tabs.length) % tabs.length);
			tabs[selected].focus();
		} },
	}, h("span", { class: "l" }, LABELS[option.label] ?? ""), h("b", {}, `${option.durationMin} min`), h("span", { class: "signs" }, rides(option).length ? rides(option).map((r) => sign(r.route, r.color)) : "A pie")));
	function select(i) {
		selected = i;
		tabs.forEach((tab, j) => { tab.setAttribute("aria-selected", String(i === j)); tab.tabIndex = i === j ? 0 : -1; });
		panel.setAttribute("aria-labelledby", `tab-${i}`);
		panel.replaceChildren(...details(plan, plan.options[i], buses));
	}
	const again = h("button", { type: "button", class: "btn", on: { click: () => reload(again, "plan_trip", toolArgs) } }, "Actualizar");
	app.replaceChildren(
		h("div", { class: "head" }, h("div", {}, h("h1", { tabindex: "-1" }, `${plan.origin.name} a ${plan.destination.name}`), h("p", { class: "dim" }, plan.destination.detail), state(plan.realtime)), toolArgs.origin && again),
		tabs.length ? h("div", { class: "tabs", role: "tablist", "aria-label": "Opciones de viaje" }, tabs) : "",
		panel,
		otherReadings("¿Sales de otro lugar?", "origin", plan.originAlternatives, plan),
		otherReadings("¿Vas a otro lugar?", "destination", plan.destinationAlternatives, plan),
		...plan.notices.filter((n) => !n.includes("puede ser varios lugares")).map((n) => h("p", { class: "note" }, n)),
		h("p", { class: "note" }, `${plan.attribution.join(". ")}. Proyecto no oficial.`),
	);
	if (tabs.length) select(0);
}

function otherReadings(title, side, places, plan) {
	if (!places?.length) return "";
	return h("section", { class: "else" }, h("strong", {}, title), h("div", {}, places.map((place) => {
		const button = h("button", { type: "button", class: "btn", on: { click: () => reload(button, "plan_trip", { ...toolArgs, origin: plan.origin.id, destination: plan.destination.id, [side]: place.id }) } }, h("b", {}, place.name), place.detail);
		return button;
	})));
}

function details(plan, option, buses) {
	const facts = [`Sales ${option.departs}, llegas ${option.arrives}`, option.transfers ? `${option.transfers} transbordo${option.transfers > 1 ? "s" : ""}` : "sin transbordos", `${option.walkMin} min a pie`];
	return [h("p", { class: "dim", style: "margin-bottom:8px" }, `${option.date ? `${option.date}. ` : ""}${facts.join(", ")}`, option.basis === "live" && aging(". Horas según los buses en vivo", ". Horas según los buses de ese momento")), map(option, buses), h("ol", { class: "trip" }, steps(plan, option))];
}

function row(kind, time, color, ...what) {
	return h("li", { class: kind, vars: color ? { "--c": color } : {} }, h("span", { class: "time" }, time), h("span", { class: "rail", "aria-hidden": "true" }), h("div", { class: "what" }, what));
}

function steps(plan, option) {
	const out = [];
	for (const leg of option.legs) {
		if (leg.type === "walk") {
			out.push(row("walk", "", "", leg.transfer && leg.from === leg.to ? `Cambia de paradero o vagón, ${leg.min} min` : `Camina ${leg.min} min hasta ${leg.to}`));
			continue;
		}
		const between = (leg.stops ?? []).slice(1, -1);
		const count = leg.stops ? leg.stops.length - 1 : leg.stopCount;
		const time = h("span", { class: leg.basis === "live" ? "live" : "" }, leg.departs);
		out.push(row("board", time, leg.color,
			h("div", {}, sign(leg.route, leg.color), " hacia ", h("strong", {}, leg.headsign)),
			h("div", {}, "Sube en ", h("strong", {}, leg.board.name), where(leg.board) && `. ${where(leg.board)}`),
			leg.live?.length ? h("div", { class: "next" }, h("span", { class: "live" }, aging("En vivo", "Se esperaba")), leg.live.map((a) => h("span", {}, aging([a.min <= 0 ? "llegando" : `en ${a.min} min`, h("span", { class: "dim" }, ` (${hour(a.at)})`)], hour(a.at)))))
				: h("div", { class: "next dim" }, `Programado a las ${leg.departs}`),
			leg.live?.length && leg.basis !== "live" && h("div", { class: "next dim" }, `Programado a las ${leg.departs}`),
			(leg.alerts ?? []).map((a) => h("p", { class: "warn" }, `${a.title}. ${a.text}`)),
			between.length ? h("details", {}, h("summary", {}, `${count} paradas, ${leg.min} min`), h("ol", { class: "stops" }, between.map((s) => h("li", { style: "display:list-item" }, s.name)))) : h("div", { class: "dim" }, `${count} parada${count === 1 ? "" : "s"}, ${leg.min} min`),
		));
		out.push(row("alight", leg.arrives, leg.color, "Baja en ", h("strong", {}, leg.alight.name)));
	}
	out.push(row("end", option.arrives, "", h("strong", {}, plan.destination.name)));
	return out;
}

/** Schematic map: the real geometry with no background tiles, so nothing leaves the view. */
function map(option, buses) {
	const legs = option.legs.filter((leg) => leg.geometry?.length > 1);
	const points = legs.flatMap((leg) => leg.geometry);
	if (points.length < 2) return "";
	const lons = points.map((p) => p[0]);
	const lats = points.map((p) => p[1]);
	const [west, east, south, north] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
	// Drawn at the size of the screen, so names stay readable on a phone.
	const [width, pad] = [Math.min(640, Math.max(280, innerWidth - 28)), 34];
	const spanX = Math.max(east - west, 0.002);
	const spanY = Math.max(north - south, 0.002);
	const scale = Math.min((width - 2 * pad) / spanX, 300 / spanY);
	const height = Math.max(140, spanY * scale + 2 * pad);
	const at = ([lon, lat]) => [width / 2 + (lon - (west + east) / 2) * scale, height / 2 - (lat - (south + north) / 2) * scale];
	const path = (line) => line.map((p, i) => `${i ? "L" : "M"}${at(p).map((n) => n.toFixed(1)).join(" ")}`).join("");
	const layers = [[], [], [], []]; // lines, stops, buses, names
	const named = [];
	for (const leg of legs) {
		const d = path(leg.geometry);
		if (leg.type === "walk") { layers[0].push(h("path", { d, fill: "none", stroke: "var(--dim)", "stroke-width": 3, "stroke-dasharray": "1 7", "stroke-linecap": "round" })); continue; }
		layers[0].push(h("path", { d, fill: "none", stroke: "var(--bg)", "stroke-width": 10, "stroke-linejoin": "round", "stroke-linecap": "round" }), h("path", { d, fill: "none", stroke: leg.color, "stroke-width": 6, "stroke-linejoin": "round", "stroke-linecap": "round" }));
		for (const stop of leg.stops ?? []) { const [x, y] = at([stop.lon, stop.lat]); layers[1].push(h("circle", { cx: x, cy: y, r: 2.2, fill: "var(--bg)" })); }
		for (const stop of [leg.board, leg.alight]) {
			const [x, y] = at([stop.lon, stop.lat]);
			// The name goes on the side the line does not take, if there is room for it.
			const near = stop === leg.board ? leg.stops?.[1] : leg.stops?.at(-2);
			const room = stop.name.length * 7 + 12;
			const left = x + room > width || (x > room && near && at([near.lon, near.lat])[0] > x + 4);
			// Two stops of one transfer are almost the same spot: one name is enough.
			const crowded = named.some(([a, b]) => Math.abs(a - x) < 90 && Math.abs(b - y) < 14);
			if (!crowded) named.push([x, y]);
			layers[1].push(h("circle", { cx: x, cy: y, r: 6, fill: "var(--bg)", stroke: leg.color, "stroke-width": 4 }));
			if (!crowded) layers[3].push(h("text", { x: x + (left ? -12 : 12), y: y + 4, "text-anchor": left ? "end" : "start", fill: "var(--ink)", stroke: "var(--soft)", "stroke-width": 4, "paint-order": "stroke" }, stop.name));
		}
	}
	const colors = new Map(rides(option).map((r) => [r.routeId, r.color]));
	let count = 0;
	for (const bus of buses) {
		const [x, y] = at([bus.lon, bus.lat]);
		if (!colors.has(bus.routeId) || x < 12 || y < 12 || x > width - 12 || y > height - 12) continue;
		count++;
		layers[2].push(h("g", { class: "bus", transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})` }, h("title", {}, `${bus.route} a las ${hour(bus.at)}`), h("rect", { x: -7, y: -7, width: 14, height: 14, rx: 4, fill: "var(--ink)" }), h("rect", { x: -4, y: -4, width: 8, height: 5, rx: 1.5, fill: "var(--bg)" })));
	}
	return h("svg", { class: "map", viewBox: `0 0 ${width} ${Math.round(height)}`, role: "img", "aria-label": `Mapa del recorrido${count ? ` con ${count} bus${count > 1 ? "es" : ""}` : ""}` }, layers);
}
