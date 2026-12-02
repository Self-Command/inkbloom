/** Actual HTTP integration around the dev middleware and a loopback OpenAI
 * fixture. Uses a temporary workspace, never the checkout or real credentials.
 * The isolated port-0 servers exercise transport/origin/abort, not app UI. */
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import test from "node:test";
import { registerStudioAi } from "../src/integration/studio-ai.ts";

const packet = (delta) =>
	`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`;
const parseEvents = (text) =>
	text
		.split("\n\n")
		.filter(Boolean)
		.map((item) => JSON.parse(item.slice(item.indexOf("data:") + 5).trim()));

async function listen(server, t) {
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	t.after(async () => {
		server.closeAllConnections();
		await new Promise((done) => server.close(done));
	});
	return `http://127.0.0.1:${server.address().port}`;
}

async function workspaceServer(t) {
	const root = await mkdtemp(join(tmpdir(), "inkbloom-ai-http-"));
	t.after(async () => {
		// The resolved deletion target must remain under the known temp parent.
		assert.ok(resolve(root).startsWith(resolve(tmpdir()) + sep));
		assert.ok(root.includes("inkbloom-ai-http-"));
		await rm(root, { recursive: true, force: true });
	});
	let mount;
	let middleware;
	registerStudioAi(
		{
			config: { base: "/author/" },
			middlewares: {
				use(path, handler) {
					mount = path;
					middleware = handler;
				},
			},
		},
		root,
	);
	const server = createServer((request, response) => {
		if (!request.url.startsWith(mount)) {
			response.statusCode = 404;
			response.end("Missing route");
			return;
		}
		void middleware(request, response, () => {
			response.statusCode = 404;
			response.end("Not handled");
		});
	});
	const origin = await listen(server, t);
	return { root, origin, endpoint: `${origin}/author/__studio/ai/` };
}

async function body(request) {
	let result = "";
	for await (const chunk of request) result += chunk;
	return JSON.parse(result);
}
const request = (baseURL, mode = "workspace") => ({
	connection: {
		baseURL: `${baseURL}/v1`,
		model: "loopback-fixture",
		apiKey: "",
	},
	messages: [
		{ role: "user", content: "Exercise the temporary fixture files only." },
	],
	mode,
});

test("HTTP SSE executes all nine workspace tools and returns their real filesystem evidence", async (t) => {
	const app = await workspaceServer(t);
	let round = 0;
	const seen = [];
	const provider = createServer(async (incoming, outgoing) => {
		const input = await body(incoming);
		assert.equal(incoming.url, "/v1/chat/completions");
		assert.equal(incoming.headers.authorization, undefined);
		assert.equal(input.tools.length, 9);
		const latest = [...input.messages]
			.reverse()
			.find((message) => message.role === "tool");
		const result = latest ? JSON.parse(latest.content) : {};
		const operations = [
			["list_files", {}],
			[
				"create_file",
				{
					path: "notes/fixture.md",
					content: "# Original\n\n:::tip\nPreserve syntax\n:::",
				},
			],
			["read_file", { path: "notes/fixture.md" }],
			[
				"apply_file_patch",
				{
					path: "notes/fixture.md",
					expectedHash: result.sha256,
					oldText: "# Original",
					newText: "# Revised",
				},
			],
			[
				"write_file",
				{
					path: "notes/fixture.md",
					expectedHash: result.sha256,
					content: "# Revised\n\n:::tip\nPreserve syntax\n:::\n",
				},
			],
			["search_files", { query: "Preserve syntax" }],
			["rename_file", { path: "notes/fixture.md", newPath: "notes/final.md" }],
			["delete_file", { path: "notes/final.md" }],
			["restore_file", { trashId: result.trashId }],
			["read_file", { path: "notes/final.md" }],
		];
		outgoing.writeHead(200, { "Content-Type": "text/event-stream" });
		if (round < operations.length) {
			const [name, args] = operations[round];
			seen.push(name);
			outgoing.end(
				packet({
					tool_calls: [
						{
							index: 0,
							id: `fixture-${round++}`,
							function: { name, arguments: JSON.stringify(args) },
						},
					],
				}) + "data: [DONE]\n\n",
			);
		} else {
			assert.match(result.content, /# Revised/);
			outgoing.write(packet({ content: "Verified " }));
			outgoing.end(packet({ content: "notes/final.md" }) + "data: [DONE]\n\n");
		}
	});
	const base = await listen(provider, t);
	const response = await fetch(app.endpoint, {
		method: "POST",
		headers: { "Content-Type": "application/json", Origin: app.origin },
		body: JSON.stringify(request(base)),
	});
	assert.equal(response.status, 200);
	assert.match(response.headers.get("content-type"), /text\/event-stream/);
	const events = parseEvents(await response.text());
	assert.equal(events.at(-1).type, "done");
	assert.equal(
		events.filter((event) => event.type === "tool-start").length,
		10,
	);
	assert.equal(
		events.filter((event) => event.type === "tool-result").length,
		10,
	);
	assert.equal(new Set(seen).size, 9);
	assert.equal(
		events
			.filter((event) => event.type === "text")
			.map((event) => event.text)
			.join(""),
		"Verified notes/final.md",
	);
	const source = await readFile(join(app.root, "notes/final.md"), "utf8");
	assert.equal(source, "# Revised\n\n:::tip\nPreserve syntax\n:::\n");
	assert.ok(
		events.some(
			(event) =>
				event.type === "tool-result" &&
				event.name === "delete_file" &&
				event.result.recoverable &&
				event.result.trashId,
		),
	);
});

test("HTTP middleware enforces its site base, method, origin and request shape", async (t) => {
	const app = await workspaceServer(t);
	assert.equal(
		(await fetch(`${app.origin}/__studio/ai/`, { method: "POST" })).status,
		404,
	);
	assert.equal((await fetch(app.endpoint)).status, 404);
	const denied = await fetch(app.endpoint, {
		method: "POST",
		headers: { Origin: "https://unrelated.example" },
		body: "{}",
	});
	assert.equal(denied.status, 403);
	assert.match(await denied.text(), /Origin/);
	const wrongType = await fetch(app.endpoint, {
		method: "POST",
		headers: { Origin: app.origin },
		body: "{}",
	});
	assert.equal(wrongType.status, 415);
	const invalid = await fetch(app.endpoint, {
		method: "POST",
		headers: { Origin: app.origin, "Content-Type": "application/json" },
		body: "{}",
	});
	assert.equal(invalid.status, 400);
	assert.match(await invalid.text(), /Invalid AI request/);
});

test("aborting the browser stream closes the provider stream before any later tool can mutate", async (t) => {
	const app = await workspaceServer(t);
	let providerClosed;
	const closed = new Promise((done) => {
		providerClosed = done;
	});
	const provider = createServer(async (incoming, outgoing) => {
		await body(incoming);
		outgoing.writeHead(200, { "Content-Type": "text/event-stream" });
		outgoing.write(packet({ content: "Waiting for cancellation" }));
		outgoing.on("close", providerClosed);
	});
	const base = await listen(provider, t);
	const abort = new AbortController();
	const response = await fetch(app.endpoint, {
		method: "POST",
		headers: { Origin: app.origin, "Content-Type": "application/json" },
		body: JSON.stringify(request(base)),
		signal: abort.signal,
	});
	const reader = response.body.getReader();
	const first = await reader.read();
	assert.match(
		new TextDecoder().decode(first.value),
		/Waiting for cancellation/,
	);
	abort.abort();
	await assert.rejects(reader.read(), /abort/i);
	await Promise.race([
		closed,
		new Promise((_, reject) => {
			const timer = setTimeout(
				() => reject(Error("Provider did not close after client cancellation")),
				3000,
			);
			timer.unref();
		}),
	]);
	await assert.rejects(
		readFile(join(app.root, "should-not-exist.md")),
		/ENOENT/,
	);
});
