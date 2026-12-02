import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { prepareFixtures, restoreFixtures } from "./fixture-content.mjs";

const ROOT = resolve(process.cwd());
prepareFixtures();

const localNode = join(ROOT, ".tmp", "node22", "node.exe");
const node = existsSync(localNode) ? localNode : process.execPath;
const astro = join(ROOT, "node_modules", "astro", "bin", "astro.mjs");
const child = spawn(
	node,
	[astro, "dev", "--port", "4321", "--host", "127.0.0.1"],
	{
		cwd: ROOT,
		stdio: "inherit",
		env: {
			...process.env,
			ASTRO_DEV_BACKGROUND: "false",
			INKBLOOM_PUBLIC_ROOT: join(ROOT, ".tmp", "playwright-public"),
		},
	},
);
mkdirSync(join(ROOT, ".tmp"), { recursive: true });
writeFileSync(
	join(ROOT, ".tmp", "playwright-site-server.pid"),
	String(child.pid ?? ""),
);

let restored = false;
let shuttingDown = false;
function restoreOnce() {
	if (restored) return;
	restored = true;
	restoreFixtures();
}

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
	process.on(signal, () => {
		if (shuttingDown) return;
		shuttingDown = true;
		child.kill(signal);
		setTimeout(() => {
			restoreOnce();
			process.exit(0);
		}, 10_000).unref();
	});
}

child.on("error", (error) => {
	restoreOnce();
	console.error("[test-server] failed to start Astro:", error);
	process.exit(1);
});

child.on("exit", (code) => {
	restoreOnce();
	process.exit(code ?? 0);
});
