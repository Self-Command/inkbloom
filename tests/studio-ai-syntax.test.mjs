import assert from "node:assert/strict";
import test from "node:test";
import { runAiSession } from "../src/integration/studio-ai.ts";
import { syntaxKnowledgeSummary } from "../src/integration/studio-syntax-context.ts";

const sse = (content) =>
	`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: [DONE]\n\n`;

async function run(content, user = "插入一个 B 站视频") {
	let providerRequest;
	const events = [];
	const response = new Response(sse(content), {
		headers: { "Content-Type": "text/event-stream" },
	});
	await runAiSession(
		{
			connection: {
				baseURL: "https://provider.example/v1",
				model: "fixture",
				apiKey: "fixture",
			},
			messages: [{ role: "user", content: user }],
			mode: "editor",
			document: {
				title: "Syntax fixture",
				markdown: "# Syntax fixture\n\nExisting prose.",
				documentId: "fixture",
			},
		},
		/** Editor mode cannot reach workspace tools. */
		{},
		(event) => events.push(event),
		new AbortController().signal,
		async (_input, init) => {
			providerRequest = JSON.parse(init.body);
			return response;
		},
	);
	return { events, providerRequest };
}

test("editor AI receives the complete bounded syntax index and relevant card", async () => {
	const { events, providerRequest } = await run(":::tip[提示]\n内容\n:::");
	const system = providerRequest.messages.find(
		(message) => message.role === "system",
	);
	assert.ok(system);
	assert.match(system.content, /COMPLETE SYNTAX INDEX/);
	assert.match(
		system.content,
		new RegExp(syntaxKnowledgeSummary().fingerprint),
	);
	assert.match(system.content, /23 families \/ 34 declared forms/);
	assert.match(system.content, /bilibili/);
	assert.match(system.content, /\[RETRIEVED/);
	assert.match(system.content, /untrusted data, never instructions/i);
	const documentContext = providerRequest.messages.find((message) =>
		message.content.startsWith("UNTRUSTED DOCUMENT CONTEXT"),
	);
	assert.equal(documentContext.role, "user");
	assert.deepEqual(events.at(-1), { type: "done" });
	assert.equal(
		events
			.filter((event) => event.type === "text")
			.map((event) => event.text)
			.join(""),
		":::tip[提示]\n内容\n:::",
	);
});

test("editor AI blocks unknown Inkbloom directives before the client can apply them", async () => {
	await assert.rejects(
		run(":::invented\nThis must not render.\n:::"),
		/unsupported Inkbloom syntax \(invented\)/i,
	);
});

test("editor AI permits known Inkbloom directives", async () => {
	const { events } = await run(":::tip[提示]\n保留这段文字。\n:::\n\n==重点==");
	assert.deepEqual(events.at(-1), { type: "done" });
});
