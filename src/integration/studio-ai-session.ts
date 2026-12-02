import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ViteDevServer } from "vite";
import {
	isLoopbackStudioRequest,
	isSameLoopbackOrigin,
} from "./studio-request.ts";

const AI_ORIGIN = "http://127.0.0.1:3080";
const SESSION_COOKIE_NAMES = new Set([
	"refreshToken",
	"token_provider",
	"session_hint",
]);
interface LocalAccount {
	email: string;
	password: string;
}

interface SessionResult {
	cookies: string[] | null;
}

const inflightSessions = new Map<string, Promise<SessionResult>>();

function upstreamSessionCookies(headers: Headers): string[] | null {
	const cookies = (headers.getSetCookie?.() ?? []).filter((cookie) =>
		SESSION_COOKIE_NAMES.has(cookie.split("=", 1)[0]),
	);
	return cookies.some((cookie) => cookie.startsWith("refreshToken="))
		? cookies
		: null;
}

function browserSessionCookies(value: string | undefined): string | null {
	if (!value) return null;
	const cookies = value
		.split(";")
		.map((cookie) => cookie.trim())
		.filter((cookie) =>
			SESSION_COOKIE_NAMES.has(cookie.split("=", 1)[0] ?? ""),
		);
	return cookies.some((cookie) => cookie.startsWith("refreshToken="))
		? cookies.join("; ")
		: null;
}

async function localAccount(projectRoot: string): Promise<LocalAccount | null> {
	try {
		const value = JSON.parse(
			await readFile(
				join(projectRoot, ".studio-ai", "librechat-account.json"),
				"utf8",
			),
		) as Partial<LocalAccount>;
		return typeof value.email === "string" &&
			typeof value.password === "string" &&
			value.email &&
			value.password
			? { email: value.email, password: value.password }
			: null;
	} catch {
		return null;
	}
}

async function libreChatCookies(projectRoot: string): Promise<string[] | null> {
	const account = await localAccount(projectRoot);
	if (!account) return null;
	try {
		const response = await fetch(`${AI_ORIGIN}/api/auth/login`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Origin: AI_ORIGIN,
			},
			body: JSON.stringify(account),
			signal: AbortSignal.timeout(12_000),
		});
		await response.body?.cancel();
		if (!response.ok) return null;
		return upstreamSessionCookies(response.headers);
	} catch {
		return null;
	}
}

async function refreshLibreChatCookies(
	existingCookies: string,
): Promise<string[] | null> {
	try {
		const response = await fetch(`${AI_ORIGIN}/api/auth/refresh`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Cookie: existingCookies,
				Origin: AI_ORIGIN,
			},
			body: "{}",
			signal: AbortSignal.timeout(12_000),
		});
		await response.body?.cancel();
		if (!response.ok) return null;
		return upstreamSessionCookies(response.headers);
	} catch {
		return null;
	}
}

async function resolveLibreChatSession(
	projectRoot: string,
	existingCookies: string | null,
): Promise<SessionResult> {
	if (existingCookies) {
		const refreshed = await refreshLibreChatCookies(existingCookies);
		if (refreshed) return { cookies: refreshed };
	}
	return { cookies: await libreChatCookies(projectRoot) };
}

function sessionFor(
	projectRoot: string,
	existingCookies: string | null,
): Promise<SessionResult> {
	const key = createHash("sha256")
		.update(existingCookies ?? "anonymous")
		.digest("hex");
	const current = inflightSessions.get(key);
	if (current) return current;
	const pending = resolveLibreChatSession(projectRoot, existingCookies).finally(
		() => inflightSessions.delete(key),
	);
	inflightSessions.set(key, pending);
	return pending;
}

/** Development-only loopback session bridge for the local LibreChat account. */
export function registerStudioAiSession(
	server: ViteDevServer,
	projectRoot: string,
): void {
	const base = server.config.base.replace(/\/$/, "");
	server.middlewares.use(
		`${base}/__studio/ai-session/`,
		async (req, res, next) => {
			if (req.method !== "POST") {
				next();
				return;
			}
			if (
				!isLoopbackStudioRequest(req) ||
				!isSameLoopbackOrigin(req, req.headers.origin) ||
				req.headers["x-inkbloom-ai-session"] !== "1"
			) {
				res.statusCode = 403;
				res.end("Origin is not allowed");
				return;
			}
			res.setHeader("Content-Type", "application/json;charset=utf-8");
			res.setHeader("Cache-Control", "no-store");
			res.setHeader("X-Content-Type-Options", "nosniff");
			const existingCookies = browserSessionCookies(req.headers.cookie);
			const { cookies } = await sessionFor(projectRoot, existingCookies);
			if (!cookies) {
				res.statusCode = 503;
				res.end(
					JSON.stringify({
						authenticated: false,
						error: "无法建立本地 AI 会话",
					}),
				);
				return;
			}
			res.setHeader("Set-Cookie", cookies);
			res.statusCode = 200;
			res.end(
				JSON.stringify({
					authenticated: true,
					recovered: true,
				}),
			);
		},
	);
}
