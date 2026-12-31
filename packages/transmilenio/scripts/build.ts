// TypeScript -> dist, plus the MCP Apps views next to the code that reads them, with the MCP Apps SDK bundled.
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const root = join(import.meta.dirname, "..");
rmSync(join(root, "dist"), { recursive: true, force: true });
const tsc = fileURLToPath(new URL("../bin/tsc", import.meta.resolve("typescript")));
const { status } = spawnSync(process.execPath, [tsc, "-p", "tsconfig.build.json"], { cwd: root, stdio: "inherit" });
if (status !== 0) process.exit(status ?? 1);
cpSync(join(root, "src/ui"), join(root, "dist/ui"), { recursive: true });
const { metafile } = buildSync({ absWorkingDir: root, metafile: true, entryPoints: [join(root, "src/ui/sdk.js")], outfile: join(root, "dist/ui/sdk.js"), allowOverwrite: true, bundle: true, minify: true, format: "iife", globalName: "McpApps", target: "es2022", banner: { js: "/* Licenses: THIRD_PARTY.txt */" } });
// The bundle carries other people's code, so their licenses travel with it.
const packages = new Set(Object.entries(Object.values(metafile.outputs)[0].inputs).flatMap(([file, { bytesInOutput }]) => (bytesInOutput ? file.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0] ?? [] : [])));
writeFileSync(join(root, "dist/ui/THIRD_PARTY.txt"), [...packages].map((dir) => `${dir.split("node_modules/").at(-1)}\n\n${readFileSync(join(root, dir, readdirSync(join(root, dir)).find((name) => /^licen[sc]e/i.test(name))!), "utf8")}`).join("\n\n"));
if (existsSync(join(root, "dist/cli.js"))) chmodSync(join(root, "dist/cli.js"), 0o755);
