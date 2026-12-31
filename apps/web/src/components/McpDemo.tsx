"use client";

import { useEffect, useRef } from "react";

const TRIP = { origin: "San Felipe", destination: "Centro Comercial Santa Fe" };

async function rpc(method: string, params: unknown): Promise<object> {
	const res = await fetch("/api/mcp", {
		method: "POST",
		headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
	});
	// One answer, as plain JSON or as a single server-sent event.
	return JSON.parse((await res.text()).replace(/^[\s\S]*?(?=\{)/, ""));
}

/** A tiny MCP Apps host: enough of the protocol to show the real view with real data. */
export function McpDemo() {
	const frame = useRef<HTMLIFrameElement>(null);
	useEffect(() => {
		const onMessage = async ({ source, data }: MessageEvent) => {
			const view = frame.current?.contentWindow;
			if (!view || source !== view || data?.jsonrpc !== "2.0") return;
			const send = (message: object) => view.postMessage({ jsonrpc: "2.0", ...message }, "*");
			const tool = (args: unknown) => rpc("tools/call", { name: "plan_trip", arguments: args });
			const failed = { error: { code: -32000, message: "No hay conexión." } };
			if (data.method === "ui/initialize")
				send({
					id: data.id,
					result: {
						protocolVersion: data.params?.protocolVersion,
						hostInfo: { name: "transmilenio-web", version: "1.0.0" },
						hostCapabilities: { serverTools: {} },
						hostContext: { theme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light", displayMode: "inline" },
					},
				});
			else if (data.method === "ui/notifications/initialized") {
				send({ method: "ui/notifications/tool-input", params: { arguments: TRIP } });
				const answer = await tool(TRIP).catch(() => ({ result: { isError: true, content: [{ type: "text", text: "No hay conexión. Recarga la página." }] } }));
				if ("result" in answer) send({ method: "ui/notifications/tool-result", params: answer.result });
			} else if (data.method === "tools/call" && data.params?.name === "plan_trip") send({ ...(await tool(data.params.arguments).catch(() => failed)), id: data.id });
		};
		addEventListener("message", onMessage);
		// The listener is up: now the view can start.
		if (frame.current) frame.current.src = "/agentes/vista";
		return () => removeEventListener("message", onMessage);
	}, []);
	return <iframe ref={frame} className="demo js" title="Ejemplo: el viaje como lo muestra un asistente" sandbox="allow-scripts" />;
}
