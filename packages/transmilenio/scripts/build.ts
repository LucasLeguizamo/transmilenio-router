// TypeScript -> dist, plus the MCP Apps views copied next to the code that reads them.
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(import.meta.dirname, "..");
rmSync(join(root, "dist"), { recursive: true, force: true });
const tsc = fileURLToPath(new URL("../bin/tsc", import.meta.resolve("typescript")));
const { status } = spawnSync(process.execPath, [tsc, "-p", "tsconfig.build.json"], { cwd: root, stdio: "inherit" });
if (status !== 0) process.exit(status ?? 1);
if (existsSync(join(root, "src/ui"))) cpSync(join(root, "src/ui"), join(root, "dist/ui"), { recursive: true });
if (existsSync(join(root, "dist/cli.js"))) chmodSync(join(root, "dist/cli.js"), 0o755);
