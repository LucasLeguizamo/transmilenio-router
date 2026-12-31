// What both views share: the connection to the host, through the official MCP Apps SDK, and small DOM helpers.
// Everything is built with DOM nodes and text, never with HTML strings, so feed text cannot inject markup.
const app = document.getElementById("app");
const host = new McpApps.App({ name: "transmilenio", version: "1.0.0" });
let toolArgs = {};
let born = NaN;

function h(tag, props, ...children) {
	const svg = ["svg", "g", "path", "circle", "rect", "text", "title"].includes(tag);
	const node = svg ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
	for (const [key, value] of Object.entries(props ?? {})) {
		if (value === undefined || value === null || value === false) continue;
		if (key === "on") for (const [type, handler] of Object.entries(value)) node.addEventListener(type, handler);
		else if (key === "vars") for (const [name, v] of Object.entries(value)) node.style.setProperty(name, v);
		else node.setAttribute(key, value === true ? "" : value);
	}
	node.append(...children.flat(Infinity).filter((c) => c !== undefined && c !== null && c !== false && c !== ""));
	return node;
}

/** Badge with the color of the route and readable text on top. */
function sign(code, color) {
	const c = /^#[0-9a-f]{6}$/i.test(color) ? color : "#555555";
	const [r, g, b] = [1, 3, 5].map((i) => (parseInt(c.slice(i, i + 2), 16) / 255) ** 2.2);
	return h("span", { class: "sign", vars: { "--c": c, "--on": 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? "#111" : "#fff" } }, code);
}

const hour = (iso) => String(iso ?? "").slice(11, 16);
const soon = (min) => (min <= 0 ? "Llegando" : `${min} min`);
/** Minutes left are true for a moment, and a chat stays open for days: old answers show `aged` instead. */
const LIFE_MS = 3 * 60_000;
const aging = (fresh, aged) => [h("span", { class: "fresh" }, fresh), h("span", { class: "aged" }, aged)];
const age = () => document.body.classList.toggle("old", Date.now() - born > LIFE_MS);
function bornAt({ arrivals, realtime }) {
	const first = arrivals?.[0];
	return first ? Date.parse(first.at) - first.min * 60_000 : Date.parse(realtime?.at);
}
function state(realtime) {
	const live = realtime?.status === "live";
	const at = realtime?.at ? hour(realtime.at) : "";
	return h("p", { class: `state${live ? " live" : ""}` }, h("span", { class: "dot", "aria-hidden": "true" }),
		live ? aging(`En vivo, datos de las ${at}`, `Datos de las ${at}, ya no son en vivo`) : realtime?.status === "stale" ? `Datos en vivo atrasados, última señal ${at}. Horarios programados` : "Horarios programados");
}

function applyContext(context) {
	if (context?.theme) McpApps.applyDocumentTheme(context.theme);
	if (context?.styles?.variables) McpApps.applyHostStyleVariables(context.styles.variables);
	const inset = context?.safeAreaInsets;
	if (inset) document.body.style.padding = ["top", "right", "bottom", "left"].map((side) => `${Number(inset[side]) || 0}px`).join(" ");
}

function show(result) {
	if (result?.isError || !result?.structuredContent) {
		app.replaceChildren(h("p", { class: "warn" }, result?.content?.find((c) => c.type === "text")?.text ?? "No pude cargar la información."));
		return;
	}
	render(result.structuredContent, result._meta ?? {});
	born = bornAt(result.structuredContent);
	age();
}

/** Runs a tool from a button and shows its answer in place. */
async function reload(button, name, args) {
	const label = button.textContent;
	button.disabled = true;
	button.textContent = "Actualizando…";
	try {
		const result = await host.callServerTool({ name, arguments: args }, { timeout: 20_000 });
		toolArgs = args;
		show(result);
		// The assistant has to talk about the trip on the screen, not about the one it asked for.
		if (host.getHostCapabilities()?.updateModelContext) host.updateModelContext({ content: result.content }).catch(() => {});
		app.querySelector("h1")?.focus();
	} catch {
		button.disabled = false;
		button.textContent = label;
		if (!document.getElementById("failed")) app.append(h("p", { id: "failed", class: "warn", role: "alert" }, "No pude actualizar. Pídeselo al asistente en el chat."));
	}
}

host.ontoolinput = (params) => { toolArgs = params.arguments ?? {}; };
host.ontoolresult = show;
host.ontoolcancelled = () => app.replaceChildren(h("p", { class: "note" }, "La consulta se canceló."));
host.onhostcontextchanged = applyContext;
const clock = setInterval(age, 15_000);
host.onteardown = () => { clearInterval(clock); return {}; };
host.connect().then(() => applyContext(host.getHostContext()));
