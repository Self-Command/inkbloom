/** Local development workspace tools. No shell execution; all paths are
 * confined to the configured project, with optimistic writes and recoverable
 * deletion. Never mounted in a production deployment. */
import { createHash, randomUUID } from "node:crypto";
import {
	lstat,
	mkdir,
	readdir,
	readFile,
	realpath,
	rename,
	stat,
	writeFile,
} from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

const excluded = new Set([
	".git",
	"node_modules",
	"dist",
	".astro",
	".references",
	".studio-trash",
	".studio-ai",
	".inkbloom",
	".cache",
	"test-results",
	"playwright-report",
	".svelte-kit",
	"coverage",
	".vercel",
	".netlify",
	".wrangler",
	".turbo",
	".zcode",
]);
const excludedFiles = new Set([
	".npmrc",
	".netrc",
	".git-credentials",
	"id_rsa",
	"id_ed25519",
	"secret_config",
	"secrets.json",
	"credentials.json",
]);
const excludedPrefixes = [
	"tools/librechat/.data",
	"tools/librechat/api/logs",
	"tools/librechat/logs",
	"tools/librechat/uploads",
	"tools/librechat/librechat.yaml",
];
function isExcludedPath(path: string): boolean {
	const normalized = path.replaceAll("\\", "/").replace(/^\.\/+/, "");
	const lower = normalized.toLowerCase();
	if (
		excludedPrefixes.some(
			(prefix) => lower === prefix || lower.startsWith(`${prefix}/`),
		)
	)
		return true;
	const parts = normalized.split("/").filter(Boolean);
	if (parts.some((part) => excluded.has(part))) return true;
	const name = parts.at(-1)?.toLowerCase() ?? "";
	if ([".env.example", ".env.sample", ".env.ci"].includes(name)) return false;
	if (name === ".env" || name.startsWith(".env.")) return true;
	if (excludedFiles.has(name)) return true;
	return /\.(?:pem|key|p12|pfx)$/i.test(name);
}
interface WorkspaceFileEntry {
	path: string;
	kind: string;
	size: number;
}

interface WorkspaceListResult {
	files: WorkspaceFileEntry[];
	truncated: boolean;
}

interface WorkspaceReadResult {
	path: string;
	content: string;
	sha256: string;
}

interface WorkspaceTools {
	execute(name: string, args: Record<string, unknown>): Promise<unknown>;
	list(path?: string, depth?: number): Promise<WorkspaceListResult>;
	read(path: string): Promise<WorkspaceReadResult>;
	resolvePath(path: string, missing?: boolean): Promise<string>;
}

export interface WorkspaceWriteValidationInput {
	path: string;
	content: string;
	operation: "create_file" | "write_file" | "apply_file_patch";
	previousContent?: string;
}

export type WorkspaceWriteValidator = (
	input: WorkspaceWriteValidationInput,
) => void | Promise<void>;

export interface WorkspaceToolsOptions {
	validateWrite?: WorkspaceWriteValidator;
}

interface JsonSchemaObject {
	type: "object";
	properties: Record<string, unknown>;
	required: string[];
	additionalProperties: false;
}

interface WorkspaceToolDefinition {
	type: "function";
	function: {
		name: string;
		description: string;
		parameters: JsonSchemaObject;
	};
}

const hash = (text: string) => createHash("sha256").update(text).digest("hex");
export function createWorkspaceTools(
	workspace: string,
	options: WorkspaceToolsOptions = {},
): WorkspaceTools {
	const root = resolve(workspace);
	const trashRoot = join(root, ".studio-trash");
	async function safe(path: string, missing = false): Promise<string> {
		if (!path || path.includes("\0") || isAbsolute(path))
			throw Error("Use a relative workspace path");
		const absolute = resolve(root, path);
		const rel = relative(root, absolute);
		if (!rel || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel))
			throw Error("Path leaves the workspace");
		if (
			process.platform === "win32" &&
			rel.split(sep).some((part) => part.includes(":"))
		)
			throw Error("Windows alternate data streams are excluded");
		if (isExcludedPath(rel))
			throw Error("Generated and internal directories are excluded");
		let parent = root;
		for (const part of rel.split(sep)) {
			parent = join(parent, part);
			try {
				if ((await lstat(parent)).isSymbolicLink())
					throw Error("Symbolic-link paths are excluded");
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code === "ENOENT" && missing)
					break;
				throw error;
			}
		}
		const actualRoot = await realpath(root);
		let existing = absolute;
		while (true) {
			try {
				const actual = await realpath(existing);
				if (actual !== actualRoot && !actual.startsWith(actualRoot + sep))
					throw Error("Resolved path leaves the workspace");
				break;
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
				existing = dirname(existing);
			}
		}
		return absolute;
	}
	async function read(path: string): Promise<WorkspaceReadResult> {
		const absolute = await safe(path);
		if ((await stat(absolute)).size > 1_000_000)
			throw Error("File exceeds the 1 MB text limit");
		const content = await readFile(absolute, "utf8");
		if (content.includes("\0"))
			throw Error("Binary files cannot be sent as text");
		return { path, content, sha256: hash(content) };
	}
	async function walk(
		folder: string,
		depth: number,
		limit: number,
		output: { path: string; kind: string; size: number }[],
	) {
		if (depth < 0 || output.length >= limit) return;
		for (const entry of await readdir(folder, { withFileTypes: true })) {
			const full = join(folder, entry.name);
			const path = relative(root, full).replaceAll("\\", "/");
			if (entry.isSymbolicLink() || isExcludedPath(path)) continue;
			if (entry.isDirectory()) {
				output.push({ path, kind: "directory", size: 0 });
				await walk(full, depth - 1, limit, output);
			} else if (entry.isFile())
				output.push({ path, kind: "file", size: (await stat(full)).size });
			if (output.length >= limit) break;
		}
	}
	async function list(path = ".", depth = 5): Promise<WorkspaceListResult> {
		const candidate = path.trim().replaceAll("\\", "/");
		const workspaceRoot =
			!candidate ||
			candidate === "." ||
			candidate === "./" ||
			candidate === "/" ||
			(isAbsolute(candidate) && resolve(candidate) === root);
		const directory = workspaceRoot ? root : await safe(candidate);
		const files: { path: string; kind: string; size: number }[] = [];
		await walk(directory, Math.min(depth, 10), 1200, files);
		return { files, truncated: files.length >= 1200 };
	}
	async function execute(
		name: string,
		args: Record<string, unknown>,
	): Promise<unknown> {
		const path = String(args.path ?? "");
		if (name === "list_files")
			return list(path || ".", Number(args.depth ?? 5));
		if (name === "read_file") return read(path);
		if (name === "search_files") {
			const query = String(args.query ?? "");
			if (!query) throw Error("Search query is required");
			const index = await list(path || ".", 8);
			const matches: { path: string; line: number; text: string }[] = [];
			for (const file of index.files) {
				if (file.kind !== "file" || file.size > 1_000_000) continue;
				try {
					const content = (await read(file.path)).content;
					content.split(/\r?\n/).forEach((line, i) => {
						if (
							matches.length < 100 &&
							line.toLocaleLowerCase().includes(query.toLocaleLowerCase())
						)
							matches.push({
								path: file.path,
								line: i + 1,
								text: line.slice(0, 600),
							});
					});
				} catch {
					/* Skip non-text/oversize entries. */
				}
				if (matches.length >= 100) break;
			}
			return { matches, truncated: matches.length >= 100 };
		}
		if (
			name === "create_file" ||
			name === "write_file" ||
			name === "apply_file_patch"
		) {
			const absolute = await safe(path, true);
			let old: string | undefined;
			try {
				old = await readFile(absolute, "utf8");
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
			}
			if (name === "create_file" && old !== undefined)
				throw Error("File already exists");
			if (name !== "create_file" && old === undefined)
				throw Error("File does not exist; use create_file");
			if (old !== undefined && String(args.expectedHash ?? "") !== hash(old))
				throw Error(
					"File changed or expectedHash missing; read the latest file before editing",
				);
			let content = String(args.content ?? "");
			if (name === "apply_file_patch") {
				const before = String(args.oldText ?? "");
				if (!before || old?.split(before).length !== 2)
					throw Error("oldText must match exactly once");
				content = old.replace(before, String(args.newText ?? ""));
			}
			if (Buffer.byteLength(content) > 1_000_000)
				throw Error("File exceeds 1 MB");
			await options.validateWrite?.({
				path,
				content,
				operation: name as WorkspaceWriteValidationInput["operation"],
				previousContent: old,
			});
			await mkdir(dirname(absolute), { recursive: true });
			await writeFile(absolute, content, "utf8");
			return {
				path,
				sha256: hash(content),
				bytes: Buffer.byteLength(content),
				operation: name,
			};
		}
		if (name === "rename_file") {
			const from = await safe(path);
			const target = String(args.newPath ?? "");
			const to = await safe(target, true);
			try {
				await lstat(to);
				throw Error("Destination exists");
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
			}
			if (!(await stat(from)).isFile())
				throw Error("Only files can be renamed");
			await mkdir(dirname(to), { recursive: true });
			await rename(from, to);
			return { path, newPath: target, operation: name };
		}
		if (name === "delete_file") {
			const source = await safe(path);
			if (!(await stat(source)).isFile())
				throw Error("Only individual files can be deleted");
			const id = randomUUID();
			const destination = join(trashRoot, id);
			await mkdir(destination, { recursive: true });
			await writeFile(
				join(destination, "metadata.json"),
				JSON.stringify({ path, deletedAt: new Date().toISOString() }),
				"utf8",
			);
			await rename(source, join(destination, "content"));
			return { path, trashId: id, recoverable: true, operation: name };
		}
		if (name === "restore_file") {
			const id = String(args.trashId ?? "");
			if (!/^[a-f0-9-]{36}$/.test(id)) throw Error("Invalid trash identifier");
			const directory = join(trashRoot, id);
			const metadata = JSON.parse(
				await readFile(join(directory, "metadata.json"), "utf8"),
			);
			const destination = await safe(metadata.path, true);
			try {
				await lstat(destination);
				throw Error("Destination exists");
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
			}
			await mkdir(dirname(destination), { recursive: true });
			await rename(join(directory, "content"), destination);
			return { path: metadata.path, restored: true };
		}
		throw Error(`Unknown workspace tool: ${name}`);
	}
	return { execute, list, read, resolvePath: safe };
}
const param = (
	properties: Record<string, unknown>,
	required: string[],
): JsonSchemaObject => ({
	type: "object",
	properties: {
		intent: {
			type: "string",
			description:
				"A concise user-facing sentence describing this exact action. Put it first. Never include JSON, secrets, hashes, or internal identifiers.",
		},
		...properties,
	},
	required: ["intent", ...required],
	additionalProperties: false,
});
const string: { type: string } = { type: "string" };
const workspaceToolDefinitionRows: Array<[string, string, JsonSchemaObject]> = [
	[
		"list_files",
		"List workspace files and directories. Omit path or use '.' for the workspace root.",
		param(
			{
				path: {
					type: "string",
					description: "Relative path. Omit or use '.' for the workspace root.",
				},
				depth: { type: "integer" },
			},
			[],
		),
	],
	[
		"read_file",
		"Read a text file and its current sha256 hash. Skip this when the host already supplied sourceHash for the current document.",
		param({ path: string }, ["path"]),
	],
	[
		"search_files",
		"Search text across workspace files, returning matching lines.",
		param({ query: string, path: string }, ["query"]),
	],
	[
		"create_file",
		"Create a new text file. Fails if it exists.",
		param({ path: string, content: string }, ["path", "content"]),
	],
	[
		"write_file",
		"Replace an existing text file. Use the host-supplied sourceHash as expectedHash for the open document; otherwise use the latest read_file hash.",
		param({ path: string, content: string, expectedHash: string }, [
			"path",
			"content",
			"expectedHash",
		]),
	],
	[
		"apply_file_patch",
		"Replace exactly one matching text segment. Use the host-supplied sourceHash when available.",
		param(
			{ path: string, oldText: string, newText: string, expectedHash: string },
			["path", "oldText", "newText", "expectedHash"],
		),
	],
	[
		"rename_file",
		"Rename or move a file within the workspace, without overwriting.",
		param({ path: string, newPath: string }, ["path", "newPath"]),
	],
	[
		"delete_file",
		"Move one file to recoverable workspace trash. Returns trashId.",
		param({ path: string }, ["path"]),
	],
	[
		"restore_file",
		"Restore a previously deleted file using trashId.",
		param({ trashId: string }, ["trashId"]),
	],
];
export const workspaceToolDefinitions: WorkspaceToolDefinition[] =
	workspaceToolDefinitionRows.map(([name, description, parameters]) => ({
		type: "function",
		function: { name, description, parameters },
	}));
