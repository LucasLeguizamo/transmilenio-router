import type { NextConfig } from "next";

const nextConfig: NextConfig = {
	// The core reads its data files at run time: ship them with the server.
	outputFileTracingIncludes: { "/*": ["../../packages/transmilenio/data/*.json", "../../packages/transmilenio/dist/ui/*", "../../packages/transmilenio/package.json"] },
	agentRules: false,
	poweredByHeader: false,
	headers: async () => [
		{
			// The framed example of the MCP view sends its own, looser framing headers.
			source: "/((?!agentes/vista).*)",
			headers: [
				{ key: "X-Content-Type-Options", value: "nosniff" },
				{ key: "X-Frame-Options", value: "DENY" },
				// A trip lives in the URL, and a trip can say where somebody lives.
				{ key: "Referrer-Policy", value: "same-origin" },
				{ key: "Permissions-Policy", value: "geolocation=(self), camera=(), microphone=()" },
				{ key: "Strict-Transport-Security", value: "max-age=63072000" },
			],
		},
	],
};

export default nextConfig;
