/** Explicit local Git publish workflow for the development authoring UI.
 *
 * This service is deliberately narrower than the MCP workspace tools:
 * - content/assets only for writes;
 * - selected-path commits, never `git add -A`;
 * - no force push, no credential storage, no shell interpolation;
 * - commit and push are separate confirmed actions.
 *
 * Git itself remains the source of truth. Callers must show the real status
 * returned by this module and must never present a local draft as published.
 */
import { execFile } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";
import { promisify } from "node:util";
import type { ViteDevServer } from "vite";
import type {
	StudioPublishCommitResult,
	StudioPublishFile,
	StudioPublishPushResult,
	StudioPublishStatus,
	StudioPublishWriteResult,
} from "../components/organisms/affine-studio/types";
import { invalidateStudioGitCache } from "./studio-git.ts";
import {
	isLoopbackStudioRequest,
	isSameLoopbackOrigin,
} from "./studio-request.ts";
import { createWorkspaceTools } from "./studio-workspace.ts";

const run = promisify(execFile);
const writeRoots = ["src/content/", "content/", "public/"] as const;
const maxBodyBytes = 1_100_000;

function redactGitText(value: string): string {
	return value
		.replace(
			/(https?:\/\/)([^/\s@]+)@/gi,
			(_match, protocol: string) => `${protocol}***@`,
		)
		.replace(
			/(Authorization:\s*(?:Bearer|Basic)\s+)[^\s]+/gi,
			(_match, prefix: string) => `${prefix}***`,
		);
}

function displayRemote(value: string): string {
	const remote = value.trim();
	if (!remote) return "";
	try {
		const url = new URL(remote);
		if (url.protocol === "http:" || url.protocol === "https:") {
			url.username = "";
			url.password = "";
			url.search = "";
			url.hash = "";
			return url.toString();
		}
	} catch {
		/* scp-style and local remotes have no URL credentials to expose. */
	}
	return redactGitText(remote);
}

export class StudioPublishError extends Error {
	readonly statusCode: number;
	readonly code: string;

	constructor(message: string, statusCode: number, code: string) {
		super(message);
		this.name = "StudioPublishError";
		this.statusCode = statusCode;
		this.code = code;
	}
}

async function git(
	root: string,
	args: string[],
	timeout = 30_000,
): Promise<string> {
	try {
		return (
			await run("git", ["-c", "core.quotePath=false", "-C", root, ...args], {
				encoding: "utf8",
				maxBuffer: 20_000_000,
				windowsHide: true,
				timeout,
			})
		).stdout;
	} catch (error) {
		const failure = error as {
			stderr?: string;
			stdout?: string;
			message?: string;
		};
		const detail = redactGitText(
			failure.stderr ||
			failure.stdout ||
			failure.message ||
				"Git command failed",
		).trim();
		throw new StudioPublishError(
			detail || "Git command failed",
			500,
			"git-failed",
		);
	}
}

async function gitMaybe(
	root: string,
	args: string[],
	timeout = 15_000,
): Promise<string> {
	try {
		return await git(root, args, timeout);
	} catch {
		return "";
	}
}

function normalizePath(input: unknown): string {
	if (typeof input !== "string")
		throw new StudioPublishError("缺少文件路径", 400, "path-required");
	const path = input
		.trim()
		.replaceAll("\\", "/")
		.replace(/^\.\/+/, "");
	if (!path || path.startsWith("/") || path.includes("\0"))
		throw new StudioPublishError("文件路径无效", 400, "invalid-path");
	if (
		!writeRoots.some(
			(root) => path === root.slice(0, -1) || path.startsWith(root),
		)
	)
		throw new StudioPublishError(
			"发布接口只允许写入内容或公共资源目录",
			403,
			"write-path-denied",
		);
	return path;
}

function parseStatusRecords(raw: string): StudioPublishFile[] {
	const tokens = raw.split("\0").filter(Boolean);
	const files: StudioPublishFile[] = [];
	for (let index = 0; index < tokens.length; index += 1) {
		const token = tokens[index];
		if (token.length < 4) continue;
		const status = token.slice(0, 2);
		const path = token.slice(3);
		const renamed = /[RC]/.test(status);
		const originalPath = renamed ? tokens[++index] : undefined;
		files.push({
			path,
			...(originalPath ? { originalPath } : {}),
			status,
			staged: status[0] !== " " && status[0] !== "?",
			unstaged: status[1] !== " ",
			untracked: status === "??",
		});
	}
	return files;
}

interface WriteInput {
	path: string;
	content: string;
	expectedHash?: string;
}

interface CommitInput {
	message: string;
	paths: string[];
	expectedHead: string;
}

interface PushInput {
	expectedHead: string;
	setUpstream?: boolean;
}

interface StudioPublishService {
	status(): Promise<StudioPublishStatus>;
	readFile(pathInput: unknown): Promise<{
		path: string;
		exists: boolean;
		content: string;
		sha256: string | null;
	}>;
	write(input: WriteInput): Promise<StudioPublishWriteResult>;
	commit(input: CommitInput): Promise<StudioPublishCommitResult>;
	push(input: PushInput): Promise<StudioPublishPushResult>;
}

export function createStudioPublish(root: string): StudioPublishService {
	const tools = createWorkspaceTools(root);

	async function visibleFiles(
		files: StudioPublishFile[],
	): Promise<StudioPublishFile[]> {
		const visibility = await Promise.all(
			files.map(async (file) => {
				try {
					await tools.resolvePath(file.path, true);
					if (file.originalPath)
						await tools.resolvePath(file.originalPath, true);
					return file;
				} catch {
					// Never expose secrets or generated/internal paths in status.
					return null;
				}
			}),
		);
		return visibility.filter((file): file is StudioPublishFile => !!file);
	}

	async function status(): Promise<StudioPublishStatus> {
		const [branch, head, remote, upstream, raw, aheadBehind] =
			await Promise.all([
				gitMaybe(root, ["branch", "--show-current"]),
				gitMaybe(root, ["rev-parse", "HEAD"]),
				gitMaybe(root, ["remote", "get-url", "origin"]),
				gitMaybe(root, [
					"rev-parse",
					"--abbrev-ref",
					"--symbolic-full-name",
					"@{upstream}",
				]),
				git(root, ["status", "--porcelain=v1", "-z", "--untracked-files=all"]),
				gitMaybe(root, [
					"rev-list",
					"--left-right",
					"--count",
					"HEAD...@{upstream}",
				]),
			]);
		const files = await visibleFiles(parseStatusRecords(raw));
		const [ahead, behind] = aheadBehind.trim().split(/\s+/).map(Number);
		const branchName = branch.trim() || "HEAD";
		return {
			branch: branchName,
			head: head.trim(),
			remote: displayRemote(remote),
			upstream: upstream.trim(),
			ahead: Number.isFinite(ahead) ? ahead : 0,
			behind: Number.isFinite(behind) ? behind : 0,
			detached: branchName === "HEAD",
			clean: files.length === 0,
			files,
			generatedAt: new Date().toISOString(),
		};
	}

	async function readFile(pathInput: unknown): Promise<{
		path: string;
		exists: boolean;
		content: string;
		sha256: string | null;
	}> {
		const path = normalizePath(pathInput);
		try {
			const result = await tools.read(path);
			return {
				path,
				exists: true,
				content: result.content,
				sha256: result.sha256,
			};
		} catch (error) {
			const code = (error as NodeJS.ErrnoException).code;
			if (code === "ENOENT")
				return { path, exists: false, content: "", sha256: null };
			throw error;
		}
	}

	async function write(input: WriteInput): Promise<StudioPublishWriteResult> {
		const path = normalizePath(input.path);
		if (typeof input.content !== "string")
			throw new StudioPublishError("缺少文件内容", 400, "content-required");
		const current = await readFile(path);
		let result: { sha256: string };
		if (current.exists) {
			if (!input.expectedHash)
				throw new StudioPublishError(
					"文件已存在，必须提供最新 hash",
					409,
					"hash-required",
				);
			if (input.expectedHash !== current.sha256)
				throw new StudioPublishError(
					"文件已被其他操作修改，请刷新后重试",
					409,
					"hash-conflict",
				);
			result = (await tools.execute("write_file", {
				path,
				content: input.content,
				expectedHash: input.expectedHash,
			})) as { sha256: string };
		} else {
			result = (await tools.execute("create_file", {
				path,
				content: input.content,
			})) as { sha256: string };
		}
		invalidateStudioGitCache(root);
		return {
			path,
			sha256: result.sha256,
			created: !current.exists,
			status: await status(),
		};
	}

	async function commit(
		input: CommitInput,
	): Promise<StudioPublishCommitResult> {
		const message =
			typeof input.message === "string" ? input.message.trim() : "";
		if (!message)
			throw new StudioPublishError("请填写提交信息", 400, "message-required");
		if (message.length > 5_000)
			throw new StudioPublishError("提交信息过长", 400, "message-too-long");
		const selected = [
			...new Set(
				Array.isArray(input.paths)
					? input.paths.filter(
							(path): path is string => typeof path === "string",
						)
					: [],
			),
		];
		if (!selected.length)
			throw new StudioPublishError("请选择至少一个文件", 400, "paths-required");
		const current = await status();
		if (!input.expectedHead || current.head !== input.expectedHead)
			throw new StudioPublishError(
				"仓库 HEAD 已变化，请刷新状态后重试",
				409,
				"head-conflict",
			);
		const files = new Map(
			current.files.map((file) => [file.path, file] as const),
		);
		const selectedFiles: StudioPublishFile[] = [];
		for (const path of selected) {
			const file = files.get(path);
			if (!file)
				throw new StudioPublishError(
					`文件不在当前待提交列表中：${path}`,
					409,
					"file-not-changed",
				);
			selectedFiles.push(file);
		}
		const paths = [
			...new Set(
				selectedFiles.flatMap((file) =>
					file.originalPath ? [file.path, file.originalPath] : [file.path],
				),
			),
		];
		const alreadyStaged = new Set(
			selectedFiles.filter((file) => file.staged).map((file) => file.path),
		);
		const newlyStaged = paths.filter((path) => !alreadyStaged.has(path));
		try {
			await git(root, ["add", "--", ...paths]);
			await git(
				root,
				["commit", "--only", "-m", message, "--", ...paths],
				60_000,
			);
		} catch (error) {
			if (newlyStaged.length)
				await gitMaybe(root, ["reset", "--", ...newlyStaged]);
			throw error;
		}
		const sha = (await git(root, ["rev-parse", "HEAD"])).trim();
		const shortSha = (await git(root, ["rev-parse", "--short", "HEAD"])).trim();
		invalidateStudioGitCache(root);
		return {
			sha,
			shortSha,
			message,
			files: selectedFiles.map((file) => file.path),
			status: await status(),
		};
	}

	async function push(input: PushInput): Promise<StudioPublishPushResult> {
		const current = await status();
		if (!input.expectedHead || current.head !== input.expectedHead)
			throw new StudioPublishError(
				"仓库 HEAD 已变化，请刷新状态后重试",
				409,
				"head-conflict",
			);
		if (current.detached)
			throw new StudioPublishError(
				"当前处于 detached HEAD，不能推送",
				409,
				"detached-head",
			);
		if (!current.remote)
			throw new StudioPublishError(
				"当前仓库没有 origin 远端",
				409,
				"remote-missing",
			);
		let args: string[];
		if (current.upstream) {
			const slash = current.upstream.indexOf("/");
			if (slash <= 0)
				throw new StudioPublishError(
					"upstream 名称无效",
					409,
					"upstream-invalid",
				);
			const remoteName = current.upstream.slice(0, slash);
			const upstreamBranch = current.upstream.slice(slash + 1);
			args = ["push", remoteName, `HEAD:${upstreamBranch}`];
		} else if (input.setUpstream === true)
			args = ["push", "--set-upstream", "origin", current.branch];
		else
			throw new StudioPublishError(
				"当前分支没有 upstream。确认后才可显式设置 origin upstream",
				409,
				"upstream-missing",
			);
		const output = await git(root, args, 180_000);
		invalidateStudioGitCache(root);
		return { output: redactGitText(output.trim()), status: await status() };
	}

	return { status, readFile, write, commit, push };
}

function readBody(req: IncomingMessage): Promise<string> {
	return new Promise((resolve, reject) => {
		let size = 0;
		let body = "";
		req.setEncoding("utf8");
		req.on("data", (chunk: string) => {
			size += Buffer.byteLength(chunk);
			if (size > maxBodyBytes) {
				reject(new StudioPublishError("请求体过大", 413, "body-too-large"));
				req.destroy();
				return;
			}
			body += chunk;
		});
		req.on("end", () => resolve(body));
		req.on("error", reject);
	});
}

function sendJson(
	res: ServerResponse,
	statusCode: number,
	value: unknown,
): void {
	res.statusCode = statusCode;
	res.setHeader("Content-Type", "application/json; charset=utf-8");
	res.setHeader("Cache-Control", "no-store");
	res.end(JSON.stringify(value));
}

export function registerStudioPublish(
	server: ViteDevServer,
	root: string,
): void {
	const base = server.config.base.replace(/\/$/, "");
	const prefix = `${base}/__studio/publish/`;
	const service = createStudioPublish(root);
	server.middlewares.use(prefix, async (req, res, next) => {
		if (
			!isLoopbackStudioRequest(req) ||
			!isSameLoopbackOrigin(req, req.headers.origin)
		) {
			sendJson(res, 403, {
				error: "Origin is not allowed",
				code: "origin-denied",
			});
			return;
		}
		const input = new URL(req.url ?? "", "http://localhost");
		const mounted = input.pathname.startsWith(prefix)
			? input.pathname.slice(prefix.length)
			: input.pathname.replace(/^\/+/, "");
		const action = mounted.replace(/^\/+|\/+$/g, "");
		try {
			if (req.method === "GET" && action === "status") {
				sendJson(res, 200, await service.status());
				return;
			}
			if (req.method === "GET" && action === "file") {
				sendJson(
					res,
					200,
					await service.readFile(input.searchParams.get("path")),
				);
				return;
			}
			if (req.method !== "POST") {
				next();
				return;
			}
			if (
				!String(req.headers["content-type"] ?? "")
					.toLowerCase()
					.startsWith("application/json")
			)
				throw new StudioPublishError(
					"Content-Type must be application/json",
					415,
					"json-required",
				);
			let body: Record<string, unknown>;
			try {
				body = JSON.parse(await readBody(req)) as Record<string, unknown>;
			} catch (error) {
				if (error instanceof StudioPublishError) throw error;
				throw new StudioPublishError("JSON 请求体无效", 400, "json-invalid");
			}
			if (action === "write") {
				sendJson(
					res,
					200,
					await service.write({
						path: String(body.path ?? ""),
						content: String(body.content ?? ""),
						expectedHash:
							typeof body.expectedHash === "string"
								? body.expectedHash
								: undefined,
					}),
				);
				return;
			}
			if (action === "commit") {
				sendJson(
					res,
					200,
					await service.commit({
						message: String(body.message ?? ""),
						paths: Array.isArray(body.paths)
							? body.paths.map((path) => String(path))
							: [],
						expectedHead: String(body.expectedHead ?? ""),
					}),
				);
				return;
			}
			if (action === "push") {
				sendJson(
					res,
					200,
					await service.push({
						expectedHead: String(body.expectedHead ?? ""),
						setUpstream: body.setUpstream === true,
					}),
				);
				return;
			}
			next();
		} catch (error) {
			if (error instanceof StudioPublishError) {
				sendJson(res, error.statusCode, {
					error: error.message,
					code: error.code,
				});
				return;
			}
			sendJson(res, 500, {
				error:
					error instanceof Error ? error.message : "Publish request failed",
				code: "publish-failed",
			});
		}
	});
}
