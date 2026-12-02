import type { ViteDevServer } from "vite";
import {
	isLoopbackStudioRequest,
	isSameLoopbackOrigin,
} from "./studio-request.ts";

const AI_TARGET = "http://127.0.0.1:3080";
const AI_START_COMMAND = "pnpm studio:ai";
const PROBE_TIMEOUT_MS = 10_000;

interface AiServiceStatus {
	reachable: boolean;
	target: string;
	checkedAt: string;
	startCommand: string;
}

async function probeAiService(): Promise<AiServiceStatus> {
	let reachable = false;
	try {
		const response = await fetch(AI_TARGET, {
			method: "GET",
			redirect: "manual",
			headers: { Accept: "text/html" },
			signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
		});
		await response.body?.cancel();
		reachable = response.status >= 200 && response.status < 500;
	} catch {
		reachable = false;
	}
	return {
		reachable,
		target: AI_TARGET,
		checkedAt: new Date().toISOString(),
		startCommand: AI_START_COMMAND,
	};
}

/** Development-only readiness probe for the local LibreChat process. */
export function registerStudioAiStatus(server: ViteDevServer): void {
	const base = server.config.base.replace(/\/$/, "");
	server.middlewares.use(
		`${base}/__studio/ai-status/`,
		async (req, res, next) => {
			if (req.method !== "GET" && req.method !== "HEAD") {
				next();
				return;
			}
			if (
				!isLoopbackStudioRequest(req) ||
				!isSameLoopbackOrigin(req, req.headers.origin)
			) {
				res.statusCode = 403;
				res.end("Origin is not allowed");
				return;
			}
			const status = await probeAiService();
			res.statusCode = 200;
			res.setHeader("Content-Type", "application/json;charset=utf-8");
			res.setHeader("Cache-Control", "no-store");
			res.setHeader("X-Content-Type-Options", "nosniff");
			res.end(req.method === "HEAD" ? undefined : JSON.stringify(status));
		},
	);
}
