import { createMcpHandler } from "@modelcontextprotocol/server";
import { createMcpServer } from "transmilenio/mcp";
import { tm } from "./core";

export const MAX_BODY = 32_000;

/** Stateless: one server per request, over the one engine of the process. */
export const mcp = createMcpHandler(() => createMcpServer(tm), { maxRequestBodySize: MAX_BODY, maxSubscriptions: 20 });
