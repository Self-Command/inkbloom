import { spawn, spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, symlinkSync } from "node:fs";
import { dirname, join } from "node:path";

const workspace = process.env.INKBLOOM_STUDIO_WORKSPACE ?? "/workspace";
const repoUrl =
	process.env.INKBLOOM_STUDIO_REPO_URL ??
	"https://github.com/Self-Command/inkbloom.git";
const gitRemote = process.env.INKBLOOM_STUDIO_GIT_REMOTE?.trim() ?? "";
const dependencies = "/app/node_modules";

function run(command, args, options = {}) {
	const result = spawnSync(command, args, {
		cwd: workspace,
		env: process.env,
		stdio: "inherit",
		...options,
	});
	if (result.status !== 0) {
		throw new Error(`${command} exited with ${result.status ?? result.signal}`);
	}
}

mkdirSync(dirname(workspace), { recursive: true });
if (!existsSync(join(workspace, ".git"))) {
	run("git", ["clone", "--branch", "main", repoUrl, workspace], {
		cwd: dirname(workspace),
	});
}

const modules = join(workspace, "node_modules");
if (!existsSync(modules)) {
	symlinkSync(dependencies, modules, "dir");
} else if (!lstatSync(modules).isSymbolicLink()) {
	console.warn(
		"[studio] workspace has its own node_modules; using it instead of the image dependencies",
	);
}

run("git", ["config", "--global", "--add", "safe.directory", workspace]);
if (gitRemote) {
	const existing = spawnSync("git", ["remote", "get-url", "origin"], {
		cwd: workspace,
		env: process.env,
		encoding: "utf8",
	});
	run(
		"git",
		existing.status === 0
			? ["remote", "set-url", "origin", gitRemote]
			: ["remote", "add", "origin", gitRemote],
	);
}
run("git", [
	"config",
	"user.name",
	process.env.INKBLOOM_STUDIO_GIT_NAME ?? "Inkbloom Studio",
]);
run("git", [
	"config",
	"user.email",
	process.env.INKBLOOM_STUDIO_GIT_EMAIL ?? "studio@spacedo.org",
]);

const astro = join(workspace, "node_modules", ".bin", "astro");
const child = spawn(astro, ["dev", "--host", "0.0.0.0", "--port", "4321"], {
	cwd: workspace,
	env: {
		...process.env,
		ASTRO_TELEMETRY_DISABLED: "1",
		CONTENT_DIR: process.env.CONTENT_DIR ?? join(workspace, "content"),
	},
	stdio: "inherit",
});

child.once("exit", (code, signal) => {
	if (signal) console.error(`[studio] Astro stopped with ${signal}`);
	process.exitCode = code ?? 1;
});

function stop(signal) {
	if (!child.killed) child.kill(signal);
}

process.on("SIGTERM", () => stop("SIGTERM"));
process.on("SIGINT", () => stop("SIGINT"));
