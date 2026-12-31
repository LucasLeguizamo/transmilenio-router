"use client";

import type { CallToolResult } from "@modelcontextprotocol/client";
import { useEffect, useRef } from "react";

const TRIP = { origin: "San Felipe", destination: "Centro Comercial Santa Fe" };

async function rpc(method: string, params: unknown): Promise<{ result: CallToolResult }> {
	const res = await fetch("/api/mcp", {
		method: "POST",
		headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
	});
	// One answer, as plain JSON or as a single server-sent event.
	return JSON.parse((await res.text()).replace(/^[\s\S]*?(?=\{)/, ""));
}

const callTool = async (args: unknown) => (await rpc("tools/call", { name: "plan_trip", arguments: args })).result;

/** A small MCP Apps host, on the official SDK: it shows the real view with real data. */
export function McpDemo() {
	const frame = useRef<HTMLIFrameElement>(null);
	useEffect(() => {
		let close = () => {};
		let gone = false;
		void import("@modelcontextprotocol/ext-apps/app-bridge").then(async ({ AppBridge, PostMessageTransport }) => {
			const view = frame.current?.contentWindow;
			if (gone || !frame.current || !view) return;
			const theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
			const bridge = new AppBridge(null, { name: "transmilenio-web", version: "1.0.0" }, { serverTools: {} }, { hostContext: { theme, displayMode: "inline" } });
			close = () => void bridge.close();
			bridge.oncalltool = ({ name, arguments: args }) => (name === "plan_trip" ? callTool(args) : Promise.reject(new Error("Solo planea viajes.")));
			bridge.oninitialized = async () => {
				await bridge.sendToolInput({ arguments: TRIP });
				await bridge.sendToolResult(await callTool(TRIP).catch(() => ({ isError: true, content: [{ type: "text" as const, text: "No hay conexión. Recarga la página." }] })));
			};
			await bridge.connect(new PostMessageTransport(view, view));
			// The listener is up: now the view can start.
			frame.current.src = "/agentes/vista";
		});
		return () => {
			gone = true;
			close();
		};
	}, []);
	return <iframe ref={frame} className="demo js" title="Ejemplo: el viaje como lo muestra un asistente" sandbox="allow-scripts" />;
}
