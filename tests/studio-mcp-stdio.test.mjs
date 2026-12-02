import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const app = join(root, "tools", "librechat");
const sdkRoot = join(
	app,
	"node_modules",
	"@modelcontextprotocol",
	"sdk",
	"dist",
	"esm",
);
const available =
	existsSync(join(sdkRoot, "client", "index.js")) &&
	existsSync(join(app, "scripts", "inkbloom-workspace-mcp.mjs"));

test("LibreChat stdio MCP executes all nine Inkbloom workspace tools", {
	skip: available ? false : "LibreChat dependencies are not installed",
}, async () => {
	const { Client } = await import(
		new URL("client/index.js", `file://${sdkRoot.replaceAll("\\", "/")}/`).href
	);
	const { StdioClientTransport } = await import(
		new URL("client/stdio.js", `file://${sdkRoot.replaceAll("\\", "/")}/`).href
	);
	const temporaryDirectory = join(root, ".mcp-stdio-test");
	const relativeDirectory = ".mcp-stdio-test";
	const path = `${relativeDirectory}/proof.md`;
	const renamedPath = `${relativeDirectory}/proof-renamed.md`;
	const client = new Client(
		{ name: "inkbloom-mcp-test", version: "1.0.0" },
		{ capabilities: {} },
	);
	const transport = new StdioClientTransport({
		command: process.execPath,
		args: ["--experimental-strip-types", "scripts/inkbloom-workspace-mcp.mjs"],
		cwd: app,
		stderr: "pipe",
	});
	const value = (result) =>
		JSON.parse(
			result.content?.find((part) => part.type === "text")?.text ?? "{}",
		);
	let trashDirectory = null;
	await mkdir(temporaryDirectory, { recursive: true });
	await client.connect(transport);
	try {
		const instructions = client.getInstructions();
		assert.match(instructions ?? "", /INKBLOOM SYNTAX AUTHORITY/);
		assert.match(instructions ?? "", /23 families \/ 34 declared forms/);
		const tools = await client.listTools();
		assert.deepEqual(tools.tools.map((tool) => tool.name).sort(), [
			"apply_file_patch",
			"create_file",
			"delete_file",
			"list_files",
			"read_file",
			"rename_file",
			"restore_file",
			"search_files",
			"write_file",
		]);
		const listed = value(
			await client.callTool({
				name: "list_files",
				arguments: { path: ".", depth: 1 },
			}),
		);
		assert.ok(Array.isArray(listed.files));
		const rejected = await client.callTool({
			name: "create_file",
			arguments: {
				path: `${relativeDirectory}/invalid.md`,
				content: ":::invented\ninvalid\n:::",
			},
		});
		assert.equal(rejected.isError, true);
		assert.match(
			rejected.content?.find((part) => part.type === "text")?.text ?? "",
			/unsupported Inkbloom syntax/i,
		);
		const created = value(
			await client.callTool({
				name: "create_file",
				arguments: {
					path,
					content: ":::tip[Keep]\nalpha\n:::\n",
				},
			}),
		);
		const read = value(
			await client.callTool({ name: "read_file", arguments: { path } }),
		);
		const patched = value(
			await client.callTool({
				name: "apply_file_patch",
				arguments: {
					path,
					expectedHash: read.sha256,
					oldText: "alpha",
					newText: "beta",
				},
			}),
		);
		const written = value(
			await client.callTool({
				name: "write_file",
				arguments: {
					path,
					expectedHash: patched.sha256,
					content: ":::tip[Keep]\nbeta gamma\n:::\n",
				},
			}),
		);
		assert.equal(written.operation, "write_file");
		const renamed = value(
			await client.callTool({
				name: "rename_file",
				arguments: { path, newPath: renamedPath },
			}),
		);
		assert.equal(renamed.operation, "rename_file");
		const searched = value(
			await client.callTool({
				name: "search_files",
				arguments: { query: "gamma", path: relativeDirectory },
			}),
		);
		assert.equal(searched.matches.length, 1);
		const deleted = value(
			await client.callTool({
				name: "delete_file",
				arguments: { path: renamedPath },
			}),
		);
		assert.equal(deleted.recoverable, true);
		trashDirectory = join(root, ".studio-trash", deleted.trashId);
		const restored = value(
			await client.callTool({
				name: "restore_file",
				arguments: { trashId: deleted.trashId },
			}),
		);
		assert.equal(restored.restored, true);
		const restoredRead = value(
			await client.callTool({
				name: "read_file",
				arguments: { path: renamedPath },
			}),
		);
		assert.equal(restoredRead.content, ":::tip[Keep]\nbeta gamma\n:::\n");
		assert.equal(created.operation, "create_file");
	} finally {
		await client.close();
		await rm(temporaryDirectory, { recursive: true, force: true });
		if (trashDirectory) {
			await rm(trashDirectory, { recursive: true, force: true }).catch(
				() => {},
			);
		}
	}
});
