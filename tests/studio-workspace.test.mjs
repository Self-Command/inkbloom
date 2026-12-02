import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { runAiSession } from "../src/integration/studio-ai.ts";
import { createWorkspaceTools } from "../src/integration/studio-workspace.ts";

test("workspace tools perform real create/read/search/patch/rename/trash/restore with conflict protection", async () => {
	const root = await mkdtemp(join(tmpdir(), "inkbloom-workspace-tools-"));
	const tools = createWorkspaceTools(root);
	await tools.execute("create_file", {
		path: "posts/example.md",
		content: "# Original\n\n:::tip\nKeep syntax\n:::",
	});
	const original = await tools.read("posts/example.md");
	await assert.rejects(
		tools.execute("write_file", {
			path: "posts/example.md",
			content: "bad",
			expectedHash: "stale",
		}),
		/File changed/,
	);
	assert.equal(
		(await tools.read("posts/example.md")).content,
		original.content,
	);
	const edited = await tools.execute("apply_file_patch", {
		path: "posts/example.md",
		oldText: "# Original",
		newText: "# Revised",
		expectedHash: original.sha256,
	});
	const rewritten = await tools.execute("write_file", {
		path: "posts/example.md",
		content: "# Revised\n\n:::tip\nKeep syntax\n:::\n",
		expectedHash: edited.sha256,
	});
	assert.ok(rewritten.sha256);
	assert.equal(
		(await tools.execute("search_files", { query: "Keep syntax" })).matches
			.length,
		1,
	);
	await tools.execute("rename_file", {
		path: "posts/example.md",
		newPath: "posts/final.md",
	});
	const deleted = await tools.execute("delete_file", {
		path: "posts/final.md",
	});
	assert.equal(deleted.recoverable, true);
	await assert.rejects(tools.read("posts/final.md"), /ENOENT/);
	await tools.execute("restore_file", { trashId: deleted.trashId });
	assert.match(
		await readFile(join(root, "posts/final.md"), "utf8"),
		/:::tip\nKeep syntax/,
	);
	assert.equal(
		(await tools.list()).files.filter((f) => f.kind === "file").length,
		1,
	);
});

test("workspace list accepts every root spelling models commonly emit", async () => {
	const root = await mkdtemp(join(tmpdir(), "inkbloom-workspace-root-"));
	await writeFile(join(root, "README.md"), "# fixture\n", "utf8");
	const workspace = createWorkspaceTools(root);
	for (const path of [undefined, "", ".", "./", "/", root]) {
		const result = await (path === undefined
			? workspace.list()
			: workspace.list(path));
		assert.ok(result.files.some((file) => file.path === "README.md"));
	}
	await rm(root, { recursive: true, force: true });
});
test("workspace tools reject traversal, internal paths and ambiguous patches", async () => {
	const tools = createWorkspaceTools(
		await mkdtemp(join(tmpdir(), "inkbloom-workspace-boundary-")),
	);
	for (const path of [
		"../outside.txt",
		"C:\\outside.txt",
		...(process.platform === "win32" ? ["file.txt:stream"] : []),
		".git/config",
		"node_modules/pkg/index.js",
		".studio-trash/fake",
	])
		await assert.rejects(tools.execute("create_file", { path, content: "no" }));
	const created = await tools.execute("create_file", {
		path: "a.txt",
		content: "same same",
	});
	await assert.rejects(
		tools.execute("apply_file_patch", {
			path: "a.txt",
			oldText: "same",
			newText: "other",
			expectedHash: created.sha256,
		}),
		/exactly once/,
	);
	assert.equal((await tools.read("a.txt")).content, "same same");
});
test("workspace tools never expose provider keys, env files, package credentials or LibreChat data", async () => {
	const root = await mkdtemp(join(tmpdir(), "inkbloom-workspace-secrets-"));
	await mkdir(join(root, ".studio-ai"), { recursive: true });
	await mkdir(join(root, "tools", "librechat", ".data", "mongodb"), {
		recursive: true,
	});
	await mkdir(join(root, "tools", "librechat", "uploads"), {
		recursive: true,
	});
	await mkdir(join(root, "content"), { recursive: true });
	await writeFile(
		join(root, ".studio-ai", "chatui.json"),
		JSON.stringify({ apiKey: "provider-secret" }),
	);
	await writeFile(join(root, ".env.local"), "TOKEN=secret\n");
	await writeFile(join(root, ".env.development"), "TOKEN=secret\n");
	await writeFile(
		join(root, ".npmrc"),
		"//registry.example/:_authToken=secret\n",
	);
	await writeFile(join(root, "private.key"), "secret");
	await writeFile(
		join(root, "tools", "librechat", ".data", "mongodb", "WiredTiger"),
		"private conversation",
	);
	await writeFile(
		join(root, "tools", "librechat", "uploads", "attachment.png"),
		"private upload",
	);
	await writeFile(
		join(root, "tools", "librechat", "librechat.yaml"),
		"apiKey: provider-secret\n",
	);
	await writeFile(join(root, ".env.example"), "TOKEN=\n");
	await writeFile(join(root, "content", "public.md"), "# Public\n");
	const tools = createWorkspaceTools(root);
	const listed = (await tools.list()).files.map((file) => file.path);
	assert.ok(listed.includes(".env.example"));
	assert.ok(listed.includes("content/public.md"));
	for (const hidden of [
		".studio-ai",
		".env.local",
		".env.development",
		".npmrc",
		"private.key",
		"tools/librechat/.data",
		"tools/librechat/uploads",
		"tools/librechat/librechat.yaml",
	])
		assert.equal(
			listed.some((path) => path === hidden || path.startsWith(`${hidden}/`)),
			false,
			`${hidden} must not be listed`,
		);
	for (const path of [
		".studio-ai/chatui.json",
		".env.local",
		".env.development",
		".npmrc",
		"private.key",
		"tools/librechat/.data/mongodb/WiredTiger",
		"tools/librechat/uploads/attachment.png",
		"tools/librechat/librechat.yaml",
	])
		await assert.rejects(tools.read(path), /excluded/);
	assert.equal((await tools.read(".env.example")).content, "TOKEN=\n");
});
const stream = (deltas) =>
	new Response(
		deltas
			.map((delta) => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`)
			.join("") + "data: [DONE]\n\n",
		{ headers: { "Content-Type": "text/event-stream" } },
	);
test("AI stream executes provider tool calls, feeds actual results back, then emits final text", async () => {
	const tools = createWorkspaceTools(
		await mkdtemp(join(tmpdir(), "inkbloom-ai-loop-")),
	);
	const events = [];
	let requests = 0;
	const fake = async (_endpoint, init) => {
		requests++;
		const body = JSON.parse(init.body);
		assert.ok(body.tools.some((t) => t.function.name === "restore_file"));
		if (requests === 1)
			return stream([
				{
					tool_calls: [
						{
							index: 0,
							id: "create1",
							function: {
								name: "create_file",
								arguments: '{"path":"note.md","content":"# A real file"}',
							},
						},
					],
				},
			]);
		const result = body.messages.find((m) => m.role === "tool");
		assert.equal(JSON.parse(result.content).path, "note.md");
		return stream([{ content: "Created " }, { content: "note.md." }]);
	};
	await runAiSession(
		{
			mode: "workspace",
			connection: {
				baseURL: "http://localhost:9999/v1",
				model: "test-model",
				apiKey: "test-only",
			},
			messages: [{ role: "user", content: "Create note.md" }],
		},
		tools,
		(event) => events.push(event),
		new AbortController().signal,
		fake,
	);
	assert.equal(requests, 2);
	assert.equal((await tools.read("note.md")).content, "# A real file");
	assert.deepEqual(
		events.map((e) => e.type),
		["tool-start", "tool-result", "text", "text", "done"],
	);
});
test("editor AI has no file tools and preserves supplied selection context", async () => {
	const tools = createWorkspaceTools(
		await mkdtemp(join(tmpdir(), "inkbloom-editor-ai-")),
	);
	const fake = async (_endpoint, init) => {
		const body = JSON.parse(init.body);
		assert.equal(body.tools, undefined);
		assert.match(body.messages[1].content, /:::tip/);
		return stream([{ content: "Revised paragraph" }]);
	};
	const events = [];
	await runAiSession(
		{
			mode: "editor",
			connection: {
				baseURL: "http://localhost:9999/v1",
				model: "test",
				apiKey: "",
			},
			messages: [{ role: "user", content: "Rewrite selection" }],
			selection: ":::tip\nA paragraph\n:::",
		},
		tools,
		(e) => events.push(e),
		new AbortController().signal,
		fake,
	);
	assert.equal(events[0].text, "Revised paragraph");
	assert.equal(events.at(-1).type, "done");
});
