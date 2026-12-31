function render({ stop, arrivals, realtime, alternatives, notice }) {
	const place = [stop.car ? `Vagón ${stop.car}, puerta ${stop.door}` : "", stop.code ? `Paradero ${stop.code}` : ""].filter(Boolean).join(". ");
	const again = h("button", { type: "button", class: "btn", on: { click: () => reload(again, "stop_arrivals", { ...toolArgs, stop: `stop:${stop.id}` }) } }, "Actualizar");
	app.replaceChildren(
		h("div", { class: "head" }, h("div", {}, h("h1", { tabindex: "-1" }, stop.name), place && h("p", { class: "dim" }, place), state(realtime), notice && h("p", { class: "dim" }, notice)), again),
		arrivals.length ? h("table", {}, h("thead", {}, h("tr", {}, ["Ruta", "Hacia", "Llega"].map((t) => h("th", { scope: "col" }, t)))),
			h("tbody", {}, arrivals.map((a) => h("tr", {}, h("td", {}, sign(a.route, a.color)), h("td", {}, a.headsign),
				h("td", {}, h("span", { class: a.basis === "live" ? "live" : "" }, aging(soon(a.min), hour(a.at))), h("span", { class: "kind" }, a.basis === "live" ? aging(`${hour(a.at)} en vivo`, "se esperaba") : aging(`${hour(a.at)} programado`, "programado")))))))
			: h("p", {}, "No hay buses en los próximos 90 minutos."),
		alternatives?.length ? h("section", { class: "else" }, h("strong", {}, "¿Buscabas otro paradero?"), h("div", {}, alternatives.map((p) => {
			const button = h("button", { type: "button", class: "btn", on: { click: () => reload(button, "stop_arrivals", { stop: p.id }) } }, h("b", {}, p.name), p.detail);
			return button;
		}))) : "",
		h("p", { class: "note" }, "Horarios y tiempo real: TransMilenio S.A. (CC-BY-SA-4.0). Proyecto no oficial."),
	);
}
