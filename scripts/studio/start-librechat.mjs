import { execFileSync, spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { createConnection } from "node:net";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
	readIndexEntryPoint,
	readRunningEntryPoint,
} from "./librechat-client-version.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const app = join(root, "tools", "librechat");
const host = "127.0.0.1";
const backendPort = 3080;
const mongoPort = 27017;
const publicOrigin =
	process.env.INKBLOOM_AI_PUBLIC_ORIGIN ?? "http://127.0.0.1:4321/studio/ai-app";
const dataDirectory = join(app, ".data");
const databaseDirectory = join(dataDirectory, "mongodb");
const databaseLog = join(dataDirectory, "mongodb.log");
let mongoProcess = null;
let backendProcess = null;
let stopping = false;

function isListening(port) {
	return new Promise((resolvePort) => {
		const socket = createConnection({ host, port });
		const finish = (value) => {
			socket.removeAllListeners();
			socket.destroy();
			resolvePort(value);
		};
		socket.setTimeout(800);
		socket.once("connect", () => finish(true));
		socket.once("timeout", () => finish(false));
		socket.once("error", () => finish(false));
	});
}

async function waitForPort(port, timeout = 30_000) {
	const deadline = Date.now() + timeout;
	while (Date.now() < deadline) {
		if (await isListening(port)) return;
		await new Promise((resolveWait) => setTimeout(resolveWait, 250));
	}
	throw new Error(`Timed out waiting for ${host}:${port}`);
}

async function waitForPortClosed(port, timeout = 15_000) {
	const deadline = Date.now() + timeout;
	while (Date.now() < deadline) {
		if (!(await isListening(port))) return;
		await new Promise((resolveWait) => setTimeout(resolveWait, 250));
	}
	throw new Error(`Timed out stopping ${host}:${port}`);
}

function listeningPid(port) {
	try {
		if (process.platform === "win32") {
			const output = execFileSync("netstat", ["-ano", "-p", "tcp"], {
				encoding: "utf8",
				windowsHide: true,
			});
			const pattern = new RegExp(
				`^\\s*TCP\\s+\\S+:${port}\\s+\\S+\\s+LISTENING\\s+(\\d+)\\s*$`,
				"im",
			);
			return Number(pattern.exec(output)?.[1] ?? 0) || null;
		}
		const output = execFileSync(
			"lsof",
			["-tiTCP:" + port, "-sTCP:LISTEN"],
			{ encoding: "utf8" },
		);
		return Number(output.trim().split(/\s+/)[0] ?? 0) || null;
	} catch {
		return null;
	}
}

async function stopStaleBackend() {
	const pid = listeningPid(backendPort);
	if (!pid) {
		throw new Error(
			`LibreChat port ${backendPort} is in use but its process could not be identified.`,
		);
	}
	if (process.platform === "win32") {
		execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
			stdio: "ignore",
			windowsHide: true,
		});
	} else {
		process.kill(pid, "SIGTERM");
	}
	await waitForPortClosed(backendPort);
}

function findMongod() {
	const explicit = process.env.MONGOD_BINARY?.trim();
	if (explicit && existsSync(explicit)) return explicit;
	const directories = [
		join(homedir(), ".cache", "mongodb-binaries"),
		join(
			app,
			"node_modules",
			".cache",
			"mongodb-memory-server",
			"mongodb-binaries",
		),
		join(
			app,
			"node_modules",
			"mongodb-memory-server-core",
			".cache",
			"mongodb-binaries",
		),
	];
	for (const directory of directories) {
		if (!existsSync(directory)) continue;
		const binary = readdirSync(directory).find(
			(name) => /^mongod.*(?:\.exe)?$/i.test(name) && !name.endsWith(".log"),
		);
		if (binary) return join(directory, binary);
	}
	return null;
}

async function ensureMongo() {
	if (await isListening(mongoPort)) {
		console.log("[librechat] reusing MongoDB on 127.0.0.1:27017");
		return;
	}
	const mongod = findMongod();
	if (!mongod) {
		throw new Error(
			"MongoDB is not running and no mongod binary was found. Set MONGOD_BINARY or install MongoDB.",
		);
	}
	await mkdir(databaseDirectory, { recursive: true });
	mongoProcess = spawn(
		mongod,
		[
			"--dbpath",
			databaseDirectory,
			"--bind_ip",
			host,
			"--port",
			String(mongoPort),
			"--wiredTigerCacheSizeGB",
			"0.5",
			"--logpath",
			databaseLog,
			"--logappend",
		],
		{ stdio: "ignore", windowsHide: true },
	);
	await waitForPort(mongoPort);
	console.log("[librechat] MongoDB ready on 127.0.0.1:27017");
}

function stop() {
	if (stopping) return;
	stopping = true;
	if (backendProcess && !backendProcess.killed) backendProcess.kill("SIGTERM");
	if (mongoProcess && !mongoProcess.killed) mongoProcess.kill("SIGTERM");
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);

if (!existsSync(join(app, "node_modules"))) {
	throw new Error(
		"LibreChat dependencies are missing. Run `npm install` in tools/librechat first.",
	);
}
if (!existsSync(join(app, ".env"))) {
	throw new Error(
		"LibreChat environment is missing. Create tools/librechat/.env; see docs/librechat-integration.md.",
	);
}
if (!existsSync(join(app, "librechat.yaml"))) {
	throw new Error(
		"LibreChat configuration is missing. Restore tools/librechat/librechat.yaml; see docs/librechat-integration.md.",
	);
}
if (!existsSync(join(app, "scripts", "inkbloom-workspace-mcp.mjs"))) {
	throw new Error("Inkbloom workspace MCP server is missing.");
}
if (!existsSync(join(app, "client", "dist", "index.html"))) {
	throw new Error(
		"LibreChat client is not built. Run `npm run build:client` in tools/librechat first.",
	);
}
if (!existsSync(join(root, ".studio-ai", "librechat-account.json"))) {
	console.warn(
		"[librechat] Local account file is missing; LibreChat will require manual user provisioning.",
	);
}

await ensureMongo();

execFileSync(
	process.execPath,
	[join(root, "scripts", "studio", "sync-librechat-agent.mjs")],
	{ cwd: root, env: process.env, stdio: "inherit" },
);

if (await isListening(backendPort)) {
	const expectedEntry = await readIndexEntryPoint(
		join(app, "client", "dist", "index.html"),
	);
	const running = await readRunningEntryPoint(`http://${host}:${backendPort}/`);
	if (running.reachable && running.entry === expectedEntry) {
		console.log(
			`[librechat] reusing current backend (${running.entry ?? "unknown entry"})`,
		);
		process.exit(0);
	}
	if (!running.reachable || !running.entry) {
		throw new Error(
			`LibreChat port ${backendPort} is occupied by a service that does not expose a recognizable client entry. Refusing to terminate it.`,
		);
	}
	console.warn(
		`[librechat] stale client ${running.entry} is running; current build is ${expectedEntry}. Restarting backend.`,
	);
	await stopStaleBackend();
	/** The previous supervisor owns the MongoDB it started and terminates it
	 *  when its backend child exits. Re-check after the restart: reuse a live
	 *  MongoDB, otherwise start one under this supervisor. */
	await ensureMongo();
}

backendProcess = spawn(process.execPath, ["api/server/index.js"], {
	cwd: app,
	env: {
		...process.env,
		NODE_ENV: "production",
		DOMAIN_CLIENT: publicOrigin,
		DOMAIN_SERVER: publicOrigin,
	},
	stdio: "inherit",
	windowsHide: true,
});
backendProcess.once("exit", (code) => {
	if (!stopping) {
		if (mongoProcess && !mongoProcess.killed) mongoProcess.kill("SIGTERM");
		process.exit(code ?? 1);
	}
});
await waitForPort(backendPort, 120_000);
console.log(`[librechat] ready through Inkbloom at ${publicOrigin}/`);
