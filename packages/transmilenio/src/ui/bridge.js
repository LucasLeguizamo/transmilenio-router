// Minimal MCP Apps view client (spec 2026-01-26): JSON-RPC over postMessage with the host.
// Everything is built with DOM nodes and text, never with HTML strings, so feed text cannot inject markup.
const app = document.getElementById("app");
const pending = new Map();
let nextId = 1;
let toolArgs = {};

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

const send = (message) => parent.postMessage({ jsonrpc: "2.0", ...message }, "*");
const request = (method, params) => new Promise((resolve, reject) => {
	const id = nextId++;
	pending.set(id, { resolve, reject });
	send({ id, method, params });
});
/** Calls a tool of this server through the host. */
const callTool = (name, args) => request("tools/call", { name, arguments: args });

/** Badge with the color of the route and readable text on top. */
function sign(code, color) {
	const c = /^#[0-9a-f]{6}$/i.test(color) ? color : "#555555";
	const [r, g, b] = [1, 3, 5].map((i) => (parseInt(c.slice(i, i + 2), 16) / 255) ** 2.2);
	return h("span", { class: "sign", vars: { "--c": c, "--on": 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? "#111" : "#fff" } }, code);
}

const hour = (iso) => String(iso ?? "").slice(11, 16);
const soon = (min) => (min <= 0 ? "Llegando" : `${min} min`);
function state(realtime) {
	const live = realtime?.status === "live";
	const at = realtime?.at ? hour(realtime.at) : "";
	return h("p", { class: `state${live ? " live" : ""}` }, h("span", { class: "dot", "aria-hidden": "true" }),
		live ? `En vivo, datos de las ${at}` : realtime?.status === "stale" ? `Datos en vivo atrasados, última señal ${at}. Horarios programados` : "Horarios programados");
}

function applyContext(context) {
	if (!context) return;
	const root = document.documentElement;
	if (context.theme === "light" || context.theme === "dark") root.style.colorScheme = context.theme;
	for (const [name, value] of Object.entries(context.styles?.variables ?? {})) if (/^--[\w-]+$/.test(name) && value) root.style.setProperty(name, value);
	const inset = context.safeAreaInsets;
	if (inset) document.body.style.padding = ["top", "right", "bottom", "left"].map((side) => `${Number(inset[side]) || 0}px`).join(" ");
}

function show(result) {
	if (result?.isError || !result?.structuredContent) {
		app.replaceChildren(h("p", { class: "warn" }, result?.content?.find((c) => c.type === "text")?.text ?? "No pude cargar la información."));
		return;
	}
	render(result.structuredContent, result._meta ?? {});
}

/** Runs a tool from a button and shows its answer in place. */
async function reload(button, name, args) {
	const label = button.textContent;
	button.disabled = true;
	button.textContent = "Actualizando…";
	try {
		const result = await callTool(name, args);
		toolArgs = args;
		show(result);
		app.querySelector("h1")?.focus();
	} catch {
		button.disabled = false;
		button.textContent = label;
		if (!document.getElementById("failed")) app.append(h("p", { id: "failed", class: "warn", role: "alert" }, "No pude actualizar. Pídeselo al asistente en el chat."));
	}
}

const sizes = new ResizeObserver(() => send({ method: "ui/notifications/size-changed", params: { height: Math.ceil(document.documentElement.getBoundingClientRect().height) } }));

addEventListener("message", ({ source, data }) => {
	if (source !== parent || data?.jsonrpc !== "2.0") return;
	if (pending.has(data.id) && !data.method) {
		const { resolve, reject } = pending.get(data.id);
		pending.delete(data.id);
		if (data.error) reject(new Error(data.error.message));
		else resolve(data.result);
		return;
	}
	if (data.method === "ui/notifications/tool-input") toolArgs = data.params?.arguments ?? {};
	else if (data.method === "ui/notifications/tool-result") show(data.params);
	else if (data.method === "ui/notifications/tool-cancelled") app.replaceChildren(h("p", { class: "note" }, "La consulta se canceló."));
	else if (data.method === "ui/notifications/host-context-changed") applyContext(data.params);
	else if (data.method === "ui/resource-teardown") {
		sizes.disconnect();
		pending.clear();
		send({ id: data.id, result: {} });
	} else if (data.method === "ping") send({ id: data.id, result: {} });
	else if (data.id !== undefined && data.method) send({ id: data.id, error: { code: -32601, message: "Method not found" } });
});

request("ui/initialize", { protocolVersion: "2026-01-26", appInfo: { name: "transmilenio", version: "1.0.0" }, appCapabilities: {} }).then((result) => {
	applyContext(result.hostContext);
	send({ method: "ui/notifications/initialized", params: {} });
	sizes.observe(document.documentElement);
});
