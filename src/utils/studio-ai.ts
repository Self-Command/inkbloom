import { url } from "./url-utils";
export interface AiConnection {
	baseURL: string;
	model: string;
	apiKey: string;
}
export interface AiMessage {
	role: "user" | "assistant";
	content: string;
}
export type AiEvent =
	| { type: "text"; text: string }
	| {
			type: "tool-start";
			id: string;
			name: string;
			args: Record<string, unknown>;
	  }
	| { type: "tool-result"; id: string; name: string; result: unknown }
	| { type: "done" }
	| { type: "error"; message: string };
const key = "inkbloom:ai:connection:v1";
export function getAiConnection(): AiConnection | null {
	if (typeof sessionStorage === "undefined") return null;
	try {
		const item = JSON.parse(sessionStorage.getItem(key) ?? "null");
		return item &&
			typeof item.baseURL === "string" &&
			typeof item.model === "string" &&
			typeof item.apiKey === "string"
			? item
			: null;
	} catch {
		return null;
	}
}
export function saveAiConnection(connection: AiConnection): void {
	const endpoint = new URL(connection.baseURL);
	if (!["https:", "http:"].includes(endpoint.protocol))
		throw Error("Invalid API URL");
	if (!connection.model.trim()) throw Error("A model is required");
	sessionStorage.setItem(
		key,
		JSON.stringify({
			...connection,
			baseURL: connection.baseURL.trim().replace(/\/$/, ""),
			model: connection.model.trim(),
		}),
	);
	window.dispatchEvent(new Event("inkbloom:ai-connection"));
}
export function clearAiConnection(): void {
	sessionStorage.removeItem(key);
	window.dispatchEvent(new Event("inkbloom:ai-connection"));
}
export async function runStudioChat({
	messages,
	mode,
	selection,
	document,
	onEvent,
	signal,
}: {
	messages: AiMessage[];
	mode: "workspace" | "editor";
	selection?: string;
	document?: { title: string; markdown: string; documentId?: string };
	onEvent: (event: AiEvent) => void;
	signal?: AbortSignal;
}): Promise<void> {
	const connection = getAiConnection();
	if (!connection) throw Error("AI connection is not configured");
	const response = await fetch(url("/__studio/ai/"), {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ connection, messages, mode, selection, document }),
		signal,
	});
	if (!response.ok) throw Error(await response.text());
	if (!response.body) throw Error("Streaming response unavailable");
	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let pending = "";
	for (;;) {
		const { value, done } = await reader.read();
		pending += decoder.decode(value, { stream: !done });
		while (pending.includes("\n\n")) {
			const split = pending.indexOf("\n\n");
			const packet = pending.slice(0, split);
			pending = pending.slice(split + 2);
			const data = packet
				.split("\n")
				.filter((line) => line.startsWith("data:"))
				.map((line) => line.slice(5).trimStart())
				.join("\n");
			if (data) {
				const event = JSON.parse(data) as AiEvent;
				onEvent(event);
				if (event.type === "error") throw Error(event.message);
			}
		}
		if (done) break;
	}
}
