import { spawnSync } from "node:child_process";
import {
	copyFileSync,
	cpSync,
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	unlinkSync,
} from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";

const ROOT = resolve(process.cwd());
const CONTENT_ROOT = join(ROOT, "src", "content");
const PUBLIC_ROOT = join(ROOT, "public");
const PUBLIC_FIXTURE_ROOT = join(ROOT, "tests", "fixtures", "public");
const TEST_PUBLIC_ROOT = join(ROOT, ".tmp", "playwright-public");
const BACKUP_ROOT = join(ROOT, ".tmp", "playwright-content-backup");
const FIXTURE_ROOT = join(ROOT, "tests", "fixtures", "content");
const USER_CONFIG = join(ROOT, "src", "user", "user-config.ts");
const USER_CONFIG_BACKUP = join(BACKUP_ROOT, "user-config.ts");
const USER_CONFIG_FIXTURE = join(ROOT, "tests", "fixtures", "user-config.ts");
const SERVER_PID_FILE = join(ROOT, ".tmp", "playwright-site-server.pid");
const CONTENT_NAMES = ["posts", "moments", "series", "snippets", "spec"];

function inside(target, label) {
	const value = resolve(target);
	const rel = relative(ROOT, value);
	if (rel === "" || (!isAbsolute(rel) && !rel.startsWith(".."))) return value;
	throw new Error(`[test-fixtures] ${label} escaped workspace: ${value}`);
}

function removeInside(target, label) {
	rmSync(inside(target, label), { recursive: true, force: true });
}

export function restoreFixtures() {
	cleanupFixtureServer();
	if (existsSync(TEST_PUBLIC_ROOT)) {
		removeInside(TEST_PUBLIC_ROOT, "remove test public root");
	}
	if (!existsSync(BACKUP_ROOT)) return false;
	for (const name of CONTENT_NAMES) {
		const current = join(CONTENT_ROOT, name);
		const backup = join(BACKUP_ROOT, name);
		if (existsSync(current)) removeInside(current, `restore ${name}`);
		if (existsSync(backup)) renameSync(backup, current);
	}
	if (existsSync(USER_CONFIG_BACKUP)) {
		copyFileSync(USER_CONFIG_BACKUP, USER_CONFIG);
	}
	removeInside(BACKUP_ROOT, "remove fixture backup");
	return true;
}

export function hasFixtureBackup() {
	return existsSync(BACKUP_ROOT);
}

export function cleanupFixtureServer() {
	if (!existsSync(SERVER_PID_FILE)) return;
	const pid = Number.parseInt(readFileSync(SERVER_PID_FILE, "utf8").trim(), 10);
	if (process.platform === "win32") {
		if (Number.isInteger(pid) && pid > 0) {
			spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
				stdio: "ignore",
				windowsHide: true,
			});
		}
	} else if (Number.isInteger(pid) && pid > 0) {
		try {
			process.kill(pid, "SIGTERM");
		} catch {
			// The process may already be gone.
		}
	}
	unlinkSync(SERVER_PID_FILE);
}

export function prepareFixtures() {
	if (existsSync(BACKUP_ROOT)) {
		console.warn("[test-fixtures] recovering an interrupted fixture run");
		restoreFixtures();
	}
	if (!existsSync(FIXTURE_ROOT)) {
		throw new Error(
			`[test-fixtures] fixture content is missing: ${FIXTURE_ROOT}`,
		);
	}
	if (!existsSync(USER_CONFIG_FIXTURE)) {
		throw new Error(
			`[test-fixtures] fixture user config is missing: ${USER_CONFIG_FIXTURE}`,
		);
	}

	mkdirSync(BACKUP_ROOT, { recursive: true });
	removeInside(TEST_PUBLIC_ROOT, "reset test public root");
	cpSync(PUBLIC_ROOT, TEST_PUBLIC_ROOT, { recursive: true });
	if (existsSync(PUBLIC_FIXTURE_ROOT)) {
		cpSync(PUBLIC_FIXTURE_ROOT, TEST_PUBLIC_ROOT, {
			recursive: true,
			force: true,
		});
	}
	for (const name of CONTENT_NAMES) {
		const current = join(CONTENT_ROOT, name);
		const backup = join(BACKUP_ROOT, name);
		if (existsSync(current)) renameSync(current, backup);
		else mkdirSync(backup, { recursive: true });
		const fixture = join(FIXTURE_ROOT, name);
		if (existsSync(fixture)) {
			cpSync(fixture, current, { recursive: true });
		} else {
			mkdirSync(current, { recursive: true });
		}
	}
	copyFileSync(USER_CONFIG, USER_CONFIG_BACKUP);
	copyFileSync(USER_CONFIG_FIXTURE, USER_CONFIG);
}
