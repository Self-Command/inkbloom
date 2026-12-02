import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const children = new Set();
let stopping = false;

function start(command, args, options = {}) {
	const child = spawn(command, args, {
		cwd: root,
		stdio: "inherit",
		windowsHide: true,
		...options,
	});
	children.add(child);
	child.once("exit", () => children.delete(child));
	return child;
}

const ai = start(process.execPath, ["scripts/studio/start-librechat.mjs"]);
const astro = start(pnpm, ["exec", "astro", "dev", "--host", "127.0.0.1"], {
	shell: process.platform === "win32",
});

ai.once("exit", (code) => {
	if (stopping) return;
	if (code && code !== 0) {
		console.error(
			`[studio] AI service exited with code ${code}; Inkbloom remains available without AI.`,
		);
	}
});

astro.once("exit", (code) => {
	if (stopping) return;
	stop(code ?? 1);
});

function stop(code = 0) {
	if (stopping) return;
	stopping = true;
	for (const child of children) {
		if (child.killed) continue;
		if (process.platform === "win32") child.kill();
		else child.kill("SIGTERM");
	}
	process.exitCode = code;
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
