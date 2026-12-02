import { request as httpRequest } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { ViteDevServer } from "vite";

const INTERNAL_AI_ORIGIN = "http://127.0.0.1:3080";
const PUBLIC_AI_PREFIX = "/studio/ai-app";

/**
 * Keeps LibreChat as the internal AI implementation while exposing it through
 * the same origin as Inkbloom. The browser only ever sees ports and routes owned
 * by the Inkbloom development server.
 */
export function registerStudioAiGateway(server: ViteDevServer): void {
	const proxy = (req: IncomingMessage, res: ServerResponse) => {
		const incoming = req.url ?? "/";
		const path = incoming.slice(PUBLIC_AI_PREFIX.length) || "/";
		const headers = {
			...req.headers,
			host: "127.0.0.1:3080",
			origin: INTERNAL_AI_ORIGIN,
		};
		const proxyRequest = httpRequest(
			{
				hostname: "127.0.0.1",
				port: 3080,
				path,
				method: req.method,
				headers,
			},
			(proxyResponse) => {
				const responseHeaders = { ...proxyResponse.headers };
				delete responseHeaders.connection;
				delete responseHeaders["keep-alive"];
				delete responseHeaders["transfer-encoding"];
				res.writeHead(proxyResponse.statusCode ?? 502, responseHeaders);
				proxyResponse.pipe(res);
			},
		);
		proxyRequest.setTimeout(120_000, () => {
			proxyRequest.destroy(new Error("AI upstream timed out"));
		});
		proxyRequest.once("error", (error) => {
			if (res.headersSent) {
				res.destroy(error);
				return;
			}
			res.statusCode = 502;
			res.setHeader("Content-Type", "application/json;charset=utf-8");
			res.end(JSON.stringify({ error: "AI service is not reachable" }));
		});
		req.once("aborted", () => proxyRequest.destroy());
		req.pipe(proxyRequest);
	};
	const httpServer = server.httpServer;
	if (!httpServer) return;
	const listeners = httpServer.listeners("request") as Array<
		(req: IncomingMessage, res: ServerResponse) => void
	>;
	httpServer.removeAllListeners("request");
	httpServer.on("request", (req, res) => {
		if ((req.url ?? "").startsWith(PUBLIC_AI_PREFIX)) {
			proxy(req, res);
			return;
		}
		for (const listener of listeners) listener.call(httpServer, req, res);
	});
}
