/** Local content/file lifecycle service for Studio.
 *
 * All operations are fixed to authoring roots and reuse the workspace path
 * guard. Deletes are recoverable file moves; history restore writes one file
 * only and never resets the repository or branch.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import type { Dirent } from "node:fs";
import { lstat, readdir, readFile, rm } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import type { ViteDevServer } from "vite";
import { stringify } from "yaml";
import type { StudioContentKind } from "../components/organisms/affine-studio/types";
import { invalidateStudioGitCache } from "./studio-git.ts";
import {
	isLoopbackStudioRequest,
	isSameLoopbackOrigin,
} from "./studio-request.ts";
import { createWorkspaceTools } from "./studio-workspace.ts";

const run = promisify(execFile);
const MAX_TEXT_BYTES = 1_000_000;
const allowedRoots = [
	"src/content/",
	"src/config/",
	"src/data/",
	"public/",
] as const;
const contentKinds: Record<
	StudioContentKind,
	{ folder: string; extension: ".md" | ".mdx"; prefix: string }
> = {
	post: {
		folder: "src/content/posts",
		extension: ".md",
		prefix: "",
	},
	moment: {
		folder: "src/content/moments",
		extension: ".md",
		prefix: "moment:",
	},
	series: {
		folder: "src/content/series",
		extension: ".md",
		prefix: "series:",
	},
	page: {
		folder: "src/content/spec",
		extension: ".md",
		prefix: "page:",
	},
};

export class StudioContentError extends Error {
	readonly status: number;
	readonly code: string;

	constructor(message: string, status = 400, code = "invalid-request") {
		super(message);
		this.name = "StudioContentError";
		this.status = status;
		this.code = code;
	}
}

export interface StudioTrashEntry {
	id: string;
	path: string;
	deletedAt: string;
	size: number;
}

export interface StudioHistoryPreview {
	sha: string;
	path: string;
	content: string;
	currentContent: string | null;
	currentHash: string | null;
}

export interface StudioContentOperations {
	file(path: string): Promise<{
		path: string;
		exists: boolean;
		content: string;
		sha256: string | null;
	}>;
	trash(): Promise<StudioTrashEntry[]>;
	write(input: {
		path: string;
		content: string;
		create?: boolean;
		expectedHash?: string;
	}): Promise<{ path: string; sha256: string; created: boolean }>;
	createContent(input: {
		kind: StudioContentKind;
		title: string;
		slug: string;
	}): Promise<{
		path: string;
		kind: StudioContentKind;
		slug: string;
		docId: string;
	}>;
	rename(input: {
		path: string;
		newPath: string;
		expectedHash: string;
	}): Promise<{ path: string; newPath: string }>;
	delete(input: {
		path: string;
		expectedHash: string;
	}): Promise<{ path: string; trashId: string; recoverable: true }>;
	restore(trashId: string): Promise<{ path: string; restored: true }>;
	historyPreview(input: {
		sha: string;
		path: string;
	}): Promise<StudioHistoryPreview>;
	restoreHistory(input: {
		sha: string;
		path: string;
		expectedHash: string | null;
	}): Promise<{ path: string; sha: string; restored: true }>;
}

const hash = (content: string) =>
	createHash("sha256").update(content, "utf8").digest("hex");

function normalizeRelativePath(value: unknown): string {
	if (typeof value !== "string") throw new StudioContentError("缺少文件路径");
	const path = value
		.trim()
		.replaceAll("\\", "/")
		.replace(/^\.\/+/, "");
	if (
		!path ||
		path.startsWith("/") ||
		path.includes("\0") ||
		path.split("/").some((part) => part === ".." || part === "")
	)
		throw new StudioContentError("文件路径无效");
	if (!allowedRoots.some((root) => path.startsWith(root)))
		throw new StudioContentError(
			"写作台只允许操作内容、配置、数据和公开资源目录",
			403,
			"path-denied",
		);
	return path;
}

function normalizeSlug(value: unknown): string {
	if (typeof value !== "string") throw new StudioContentError("缺少 slug");
	const slug = value.trim();
	if (
		!slug ||
		slug.length > 100 ||
		!/^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u.test(slug)
	)
		throw new StudioContentError("slug 只能包含文字、数字、短横线和下划线");
	return slug;
}

function validateExpectedHash(value: unknown): string {
	if (typeof value !== "string" || !/^[a-f0-9]{64}$/i.test(value))
		throw new StudioContentError(
			"expectedHash 必须是 SHA-256",
			400,
			"hash-required",
		);
	return value;
}

function contentTemplate(kind: StudioContentKind, title: string): string {
	const now = new Date().toISOString();
	const frontmatter =
		kind === "post"
			? {
					title,
					published: now,
					description: "",
					tags: [],
					draft: true,
				}
			: kind === "moment"
				? {
						published: now,
						pinned: false,
						tags: [],
						draft: true,
					}
				: kind === "series"
					? {
							title,
							status: "ongoing",
							defaultCategory: "",
						}
					: {
							title,
							description: "",
						};
	const yaml = stringify(frontmatter, { lineWidth: 0, indent: 2 }).trimEnd();
	const body =
		kind === "post"
			? `\n# ${title}\n`
			: kind === "moment"
				? `\n${title}\n`
				: "\n";
	return `---\n${yaml}\n---\n${body}`;
}

function routeOf(request: IncomingMessage, prefix: string): string {
	const raw = (request.url ?? "/").split("?")[0];
	return (
		(raw.startsWith(prefix) ? raw.slice(prefix.length) : raw).replace(
			/\/+$/,
			"",
		) || "/"
	);
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
	return new Promise((resolveBody, rejectBody) => {
		const chunks: Buffer[] = [];
		let size = 0;
		req.on("data", (chunk: Buffer) => {
			size += chunk.length;
			if (size > MAX_TEXT_BYTES + 64_000) {
				rejectBody(new StudioContentError("请求体超过限制", 413));
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => {
			try {
				const value: unknown = JSON.parse(
					Buffer.concat(chunks).toString("utf8"),
				);
				if (!value || typeof value !== "object" || Array.isArray(value))
					throw new Error();
				resolveBody(value as Record<string, unknown>);
			} catch {
				rejectBody(new StudioContentError("JSON 请求无效"));
			}
		});
		req.on("error", rejectBody);
	});
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
	res.statusCode = status;
	res.setHeader("Content-Type", "application/json; charset=utf-8");
	res.setHeader("Cache-Control", "no-store");
	res.end(JSON.stringify(payload));
}

export function createStudioContentOperations(
	root: string,
): StudioContentOperations {
	const projectRoot = resolve(root);
	const tools = createWorkspaceTools(projectRoot);
	const trashRoot = join(projectRoot, ".studio-trash");

	async function readFileState(path: string) {
		const normalized = normalizeRelativePath(path);
		const absolute = await tools.resolvePath(normalized);
		const info = await lstat(absolute);
		if (!info.isFile() || info.isSymbolicLink())
			throw new StudioContentError("只允许操作普通文件", 422);
		if (info.size > MAX_TEXT_BYTES)
			throw new StudioContentError("文件超过 1 MB", 413);
		const content = await readFile(absolute, "utf8");
		if (content.includes("\0"))
			throw new StudioContentError("二进制文件不能作为文本编辑", 422);
		return { path: normalized, content, sha256: hash(content) };
	}

	async function file(path: string) {
		try {
			const state = await readFileState(path);
			return { ...state, exists: true };
		} catch (error) {
			const code =
				error && typeof error === "object" && "code" in error ? error.code : "";
			const message = error instanceof Error ? error.message : "";
			if (code === "ENOENT" || /ENOENT|no such file/i.test(message))
				return {
					path: normalizeRelativePath(path),
					exists: false,
					content: "",
					sha256: null,
				};
			throw error;
		}
	}

	async function trash(): Promise<StudioTrashEntry[]> {
		let entries: Dirent[];
		try {
			entries = await readdir(trashRoot, { withFileTypes: true });
		} catch {
			return [];
		}
		const items = await Promise.all(
			entries
				.filter(
					(entry) =>
						entry.isDirectory() &&
						/^[a-f0-9-]{36}$/i.test(entry.name) &&
						entry.name !== "media" &&
						entry.name !== "media-albums",
				)
				.map(async (entry): Promise<StudioTrashEntry | null> => {
					try {
						const directory = join(trashRoot, entry.name);
						const metadata = JSON.parse(
							await readFile(join(directory, "metadata.json"), "utf8"),
						) as { path?: unknown; deletedAt?: unknown };
						const path = normalizeRelativePath(metadata.path);
						const info = await lstat(join(directory, "content"));
						if (!info.isFile()) return null;
						return {
							id: entry.name,
							path,
							deletedAt:
								typeof metadata.deletedAt === "string"
									? metadata.deletedAt
									: "",
							size: info.size,
						};
					} catch {
						return null;
					}
				}),
		);
		return items
			.filter((item): item is StudioTrashEntry => item !== null)
			.toSorted((a, b) => b.deletedAt.localeCompare(a.deletedAt));
	}

	async function write(input: {
		path: string;
		content: string;
		create?: boolean;
		expectedHash?: string;
	}) {
		const path = normalizeRelativePath(input.path);
		if (typeof input.content !== "string")
			throw new StudioContentError("content 必须是文本");
		if (Buffer.byteLength(input.content) > MAX_TEXT_BYTES)
			throw new StudioContentError("文件超过 1 MB", 413);
		const current = await file(path);
		if (input.create) {
			if (current.exists)
				throw new StudioContentError("目标文件已存在", 409, "exists");
			await tools.execute("create_file", { path, content: input.content });
		} else {
			if (!current.exists)
				throw new StudioContentError("目标文件不存在", 404, "missing");
			const expectedHash = validateExpectedHash(input.expectedHash);
			if (current.sha256 !== expectedHash)
				throw new StudioContentError(
					"文件在读取后发生变化",
					409,
					"hash-conflict",
				);
			await tools.execute("write_file", {
				path,
				content: input.content,
				expectedHash,
			});
		}
		invalidateStudioGitCache(projectRoot);
		return {
			path,
			sha256: hash(input.content),
			created: Boolean(input.create),
		};
	}

	async function createContent(input: {
		kind: StudioContentKind;
		title: string;
		slug: string;
	}) {
		if (!Object.hasOwn(contentKinds, input.kind))
			throw new StudioContentError("未知内容类型", 404);
		const definition = contentKinds[input.kind];
		const title = input.title.replace(/\s+/g, " ").trim();
		if (!title) throw new StudioContentError("标题不能为空");
		if (title.length > 160) throw new StudioContentError("标题不能超过 160 字");
		const slug = normalizeSlug(input.slug);
		const path = `${definition.folder}/${slug}${definition.extension}`;
		const current = await file(path);
		if (current.exists)
			throw new StudioContentError("同 slug 内容已存在", 409, "exists");
		await tools.execute("create_file", {
			path,
			content: contentTemplate(input.kind, title),
		});
		invalidateStudioGitCache(projectRoot);
		return {
			path,
			kind: input.kind,
			slug,
			docId: `${definition.prefix}${slug}`,
		};
	}

	async function rename(input: {
		path: string;
		newPath: string;
		expectedHash: string;
	}) {
		const path = normalizeRelativePath(input.path);
		const newPath = normalizeRelativePath(input.newPath);
		const current = await readFileState(path);
		if (current.sha256 !== validateExpectedHash(input.expectedHash))
			throw new StudioContentError(
				"文件在读取后发生变化",
				409,
				"hash-conflict",
			);
		const target = await file(newPath);
		if (target.exists)
			throw new StudioContentError("目标路径已存在", 409, "exists");
		await tools.execute("rename_file", { path, newPath });
		invalidateStudioGitCache(projectRoot);
		return { path, newPath };
	}

	async function deleteFile(input: { path: string; expectedHash: string }) {
		const path = normalizeRelativePath(input.path);
		const current = await readFileState(path);
		if (current.sha256 !== validateExpectedHash(input.expectedHash))
			throw new StudioContentError(
				"文件在读取后发生变化",
				409,
				"hash-conflict",
			);
		const result = (await tools.execute("delete_file", {
			path,
		})) as { trashId?: string };
		if (!result.trashId)
			throw new StudioContentError("回收站记录创建失败", 500);
		invalidateStudioGitCache(projectRoot);
		return {
			path,
			trashId: result.trashId,
			recoverable: true as const,
		};
	}

	async function restore(trashId: string) {
		if (!/^[a-f0-9-]{36}$/i.test(trashId))
			throw new StudioContentError("回收站记录无效");
		const result = (await tools.execute("restore_file", {
			trashId,
		})) as { path?: string };
		if (!result.path) throw new StudioContentError("恢复失败", 500);
		await rm(join(trashRoot, trashId), {
			recursive: true,
			force: true,
		}).catch(() => undefined);
		invalidateStudioGitCache(projectRoot);
		return { path: result.path, restored: true as const };
	}

	async function gitShow(sha: string, path: string): Promise<string> {
		if (!/^[a-f0-9]{7,40}$/i.test(sha))
			throw new StudioContentError("提交 SHA 无效");
		const normalized = normalizeRelativePath(path);
		try {
			const { stdout } = await run(
				"git",
				[
					"-c",
					"core.quotePath=false",
					"-C",
					projectRoot,
					"show",
					`${sha}:${normalized}`,
				],
				{
					encoding: "utf8",
					maxBuffer: MAX_TEXT_BYTES + 64_000,
					windowsHide: true,
				},
			);
			if (Buffer.byteLength(stdout) > MAX_TEXT_BYTES)
				throw new StudioContentError("历史文件超过 1 MB", 413);
			if (stdout.includes("\0"))
				throw new StudioContentError("不能恢复二进制历史文件", 422);
			return stdout;
		} catch (error) {
			if (error instanceof StudioContentError) throw error;
			throw new StudioContentError("该提交中找不到此文件", 404, "missing");
		}
	}

	async function historyPreview(input: { sha: string; path: string }) {
		const path = normalizeRelativePath(input.path);
		const content = await gitShow(input.sha, path);
		const current = await file(path);
		return {
			sha: input.sha,
			path,
			content,
			currentContent: current.exists ? current.content : null,
			currentHash: current.sha256,
		};
	}

	async function restoreHistory(input: {
		sha: string;
		path: string;
		expectedHash: string | null;
	}) {
		const path = normalizeRelativePath(input.path);
		const content = await gitShow(input.sha, path);
		const current = await file(path);
		const expected =
			typeof input.expectedHash === "string" ? input.expectedHash : null;
		if ((current.sha256 ?? null) !== expected)
			throw new StudioContentError(
				"当前文件在预览后发生变化",
				409,
				"hash-conflict",
			);
		if (current.exists)
			await tools.execute("write_file", {
				path,
				content,
				expectedHash: current.sha256,
			});
		else await tools.execute("create_file", { path, content });
		invalidateStudioGitCache(projectRoot);
		return { path, sha: input.sha, restored: true as const };
	}

	return {
		file,
		trash,
		write,
		createContent,
		rename,
		delete: deleteFile,
		restore,
		historyPreview,
		restoreHistory,
	};
}

export function registerStudioContentOps(
	server: ViteDevServer,
	root: string,
): void {
	const base = server.config.base.replace(/\/$/, "");
	const prefix = `${base}/__studio/content`;
	const operations = createStudioContentOperations(root);
	server.middlewares.use(`${prefix}/`, async (req, res) => {
		if (
			!isLoopbackStudioRequest(req) ||
			!isSameLoopbackOrigin(req, req.headers.origin)
		) {
			sendJson(res, 403, {
				error: { code: "forbidden", message: "仅允许本机同源访问" },
			});
			return;
		}
		const route = routeOf(req, prefix);
		const url = new URL(req.url ?? "/", "http://localhost");
		try {
			if (req.method === "GET") {
				if (route === "/file") {
					sendJson(
						res,
						200,
						await operations.file(url.searchParams.get("path") ?? ""),
					);
					return;
				}
				if (route === "/trash") {
					sendJson(res, 200, { entries: await operations.trash() });
					return;
				}
				if (route === "/history-preview") {
					sendJson(
						res,
						200,
						await operations.historyPreview({
							sha: url.searchParams.get("sha") ?? "",
							path: url.searchParams.get("path") ?? "",
						}),
					);
					return;
				}
			}
			if (req.method === "POST") {
				if (
					typeof req.headers["content-type"] !== "string" ||
					!req.headers["content-type"]
						.toLowerCase()
						.startsWith("application/json")
				) {
					sendJson(res, 415, {
						error: { code: "media-type", message: "必须使用 JSON" },
					});
					return;
				}
				const body = await readJsonBody(req);
				if (route === "/write") {
					sendJson(
						res,
						200,
						await operations.write({
							path: String(body.path ?? ""),
							content: String(body.content ?? ""),
							create: body.create === true,
							expectedHash:
								typeof body.expectedHash === "string"
									? body.expectedHash
									: undefined,
						}),
					);
					return;
				}
				if (route === "/create-content") {
					sendJson(
						res,
						200,
						await operations.createContent({
							kind: String(body.kind ?? "") as StudioContentKind,
							title: String(body.title ?? ""),
							slug: String(body.slug ?? ""),
						}),
					);
					return;
				}
				if (route === "/rename") {
					sendJson(
						res,
						200,
						await operations.rename({
							path: String(body.path ?? ""),
							newPath: String(body.newPath ?? ""),
							expectedHash: String(body.expectedHash ?? ""),
						}),
					);
					return;
				}
				if (route === "/delete") {
					sendJson(
						res,
						200,
						await operations.delete({
							path: String(body.path ?? ""),
							expectedHash: String(body.expectedHash ?? ""),
						}),
					);
					return;
				}
				if (route === "/restore") {
					sendJson(
						res,
						200,
						await operations.restore(String(body.trashId ?? "")),
					);
					return;
				}
				if (route === "/restore-history") {
					sendJson(
						res,
						200,
						await operations.restoreHistory({
							sha: String(body.sha ?? ""),
							path: String(body.path ?? ""),
							expectedHash:
								typeof body.expectedHash === "string"
									? body.expectedHash
									: null,
						}),
					);
					return;
				}
			}
			sendJson(res, 404, {
				error: { code: "not-found", message: "未知内容操作" },
			});
		} catch (error) {
			sendJson(res, error instanceof StudioContentError ? error.status : 500, {
				error: {
					code:
						error instanceof StudioContentError
							? error.code
							: "operation-failed",
					message: error instanceof Error ? error.message : "内容操作失败",
				},
			});
		}
	});
}
