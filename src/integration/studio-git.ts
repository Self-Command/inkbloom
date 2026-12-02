/** Read-only Git data adapter for the CMS file browser and version history.
 * Git is invoked as an executable with argument arrays, never as a shell. */
import { execFile } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { promisify } from "node:util";
import type { ViteDevServer } from "vite";
import type {
	StudioCommit,
	StudioCommitFile,
	StudioCommitSummary,
	StudioFile,
	StudioRepositoryInfo,
} from "../components/organisms/affine-studio/types";
import {
	isLoopbackStudioRequest,
	isSameLoopbackOrigin,
} from "./studio-request.ts";
import { createWorkspaceTools } from "./studio-workspace.ts";

const run = promisify(execFile);
async function git(root: string, args: string[]): Promise<string> {
	return (
		await run("git", ["-c", "core.quotePath=false", "-C", root, ...args], {
			encoding: "utf8",
			maxBuffer: 20_000_000,
			windowsHide: true,
		})
	).stdout;
}
const cache = new Map<
	string,
	{
		time: number;
		value: {
			files: StudioFile[];
			commits: StudioCommit[];
			repo: StudioRepositoryInfo;
		};
	}
>();
export function invalidateStudioGitCache(root: string = process.cwd()): void {
	cache.delete(root);
}
export async function loadStudioGitRepository(
	root: string = process.cwd(),
): Promise<{
	files: StudioFile[];
	commits: StudioCommit[];
	repo: StudioRepositoryInfo;
}> {
	const hit = cache.get(root);
	if (hit && Date.now() - hit.time < 2000) return hit.value;
	const [head, branch, remote, branchList, log, tracked, untracked, latest] =
		await Promise.all([
			git(root, ["rev-parse", "HEAD"]),
			git(root, ["branch", "--show-current"]),
			git(root, ["remote", "get-url", "origin"]).catch(() => ""),
			git(root, ["for-each-ref", "--format=%(refname:short)", "refs/heads/"]),
			git(root, [
				"log",
				"-40",
				"--format=%H%x00%h%x00%s%x00%an%x00%aI%x00%P%x00",
			]),
			git(root, ["ls-files", "-z"]),
			git(root, ["ls-files", "--others", "--exclude-standard", "-z"]),
			git(root, [
				"log",
				"-80",
				"--format=COMMIT:%H%x00%h%x00%s%x00%an%x00%aI",
				"--name-only",
			]),
		]);
	const location = remote
		.trim()
		.replace(/\.git$/, "")
		.match(/[:/]([^/:]+)\/([^/]+)$/);
	const repo: StudioRepositoryInfo = {
		owner: location?.[1] ?? "",
		name: location?.[2] ?? "Workspace",
		branch: branch.trim() || "HEAD",
		head: head.trim(),
		branches: branchList.trim().split("\n").filter(Boolean),
	};
	const lastCommits = new Map<string, StudioCommitSummary>();
	let current: StudioCommitSummary | undefined;
	for (const line of latest.split("\n")) {
		if (line.startsWith("COMMIT:")) {
			const [sha, shortSha, message, author, date] = line.slice(7).split("\0");
			current = { sha, shortSha, message, author, date };
		} else if (line && current && !lastCommits.has(line))
			lastCommits.set(line, current);
	}
	const visiblePaths = [
		...new Set(`${tracked}\0${untracked}`.split("\0").filter(Boolean)),
	].filter((path) => !path.startsWith("tests/fixtures/"));
	const files = await Promise.all(
		visiblePaths.map(async (path): Promise<StudioFile | null> => {
			try {
				const size = (await stat(join(root, path))).size;
				const extension = extname(path).toLowerCase();
				const kind: StudioFile["kind"] = /\.(?:md|mdx)$/.test(path)
					? "markdown"
					: /\.(?:ya?ml|json|toml)$/.test(path)
						? "config"
						: /\.(?:png|jpe?g|webp|gif|avif|svg)$/.test(path)
							? "image"
							: "code";
				return {
					path,
					content: "",
					kind,
					size,
					binary:
						![
							".md",
							".mdx",
							".ts",
							".tsx",
							".js",
							".mjs",
							".cjs",
							".json",
							".yaml",
							".yml",
							".toml",
							".css",
							".styl",
							".scss",
							".svelte",
							".astro",
							".html",
							".txt",
							".svg",
							".xml",
							".sh",
							".ps1",
						].includes(extension) && !!extension,
					lastCommit: lastCommits.get(path),
				};
			} catch {
				return null;
			}
		}),
	);
	const commits: StudioCommit[] = [];
	for (const row of log.trim().split("\n")) {
		if (!row) continue;
		const [sha, shortSha, message, author, date, parents] = row.split("\0");
		const [stats, statuses, patch] = await Promise.all([
			git(root, ["show", "--format=", "--numstat", sha]),
			git(root, [
				"diff-tree",
				"--root",
				"--no-commit-id",
				"--name-status",
				"-r",
				sha,
			]),
			git(root, [
				"show",
				"--format=",
				"--no-ext-diff",
				"--no-color",
				"--no-renames",
				sha,
			]),
		]);
		const statusMap = new Map(
			statuses
				.trim()
				.split("\n")
				.map((line) => {
					const [status, ...path] = line.split("\t");
					return [path.join("\t"), status];
				}),
		);
		const chunks = patch.split(/^diff --git /m).slice(1);
		const patchMap = new Map<string, string>();
		for (const chunk of chunks) {
			const newline = chunk.indexOf("\n");
			const header = chunk.slice(0, newline);
			const path = header
				.slice(header.lastIndexOf(" b/") + 3)
				.replace(/^"|"$/g, "");
			patchMap.set(path, `diff --git ${chunk}`);
		}
		const changed: StudioCommitFile[] = stats
			.trim()
			.split("\n")
			.filter(Boolean)
			.map((line) => {
				const [add, del, ...parts] = line.split("\t");
				const path = parts.join("\t");
				const source = patchMap.get(path) ?? "";
				return {
					path,
					status: statusMap.get(path) ?? "M",
					additions: add === "-" ? 0 : Number(add),
					deletions: del === "-" ? 0 : Number(del),
					binary: add === "-",
					patch: source.slice(0, 80_000),
					truncated: source.length > 80_000,
				};
			});
		commits.push({
			sha,
			shortSha,
			message,
			author,
			date,
			parent: parents?.split(" ").filter(Boolean)[0],
			files: changed,
		});
	}
	const value = {
		files: files.filter((file): file is StudioFile => file !== null),
		commits,
		repo,
	};
	cache.set(root, { time: Date.now(), value });
	return value;
}
export function registerStudioGit(server: ViteDevServer, root: string): void {
	const base = server.config.base.replace(/\/$/, "");
	const tools = createWorkspaceTools(root);
	server.middlewares.use(
		`${base}/__studio/repository/`,
		async (req, res, next) => {
			if (req.method !== "GET") {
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
			try {
				const input = new URL(req.url ?? "", "http://localhost");
				const path = input.searchParams.get("path");
				if (!path) {
					res.setHeader("Content-Type", "application/json");
					res.end(JSON.stringify(await loadStudioGitRepository(root)));
					return;
				}
				const absolute = await tools.resolvePath(path);
				const size = (await stat(absolute)).size;
				if (size > 30_000_000)
					throw Error("File exceeds preview download limit");
				const content = await readFile(absolute);
				const binary =
					content.includes(0) ||
					/\.(?:png|jpe?g|webp|gif|avif|woff2?|ttf|mp3|wav|mp4|zip)$/i.test(
						path,
					);
				if (
					input.searchParams.get("raw") === "1" ||
					input.searchParams.get("download") === "1"
				) {
					const mime: Record<string, string> = {
						".png": "image/png",
						".jpg": "image/jpeg",
						".jpeg": "image/jpeg",
						".webp": "image/webp",
						".gif": "image/gif",
						".avif": "image/avif",
						".svg": "image/svg+xml",
					};
					res.setHeader(
						"Content-Type",
						mime[extname(path).toLowerCase()] ?? "text/plain;charset=utf-8",
					);
					res.setHeader("X-Content-Type-Options", "nosniff");
					if (mime[extname(path).toLowerCase()] === "image/svg+xml")
						res.setHeader(
							"Content-Security-Policy",
							"default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; sandbox",
						);
					if (input.searchParams.get("download") === "1")
						res.setHeader(
							"Content-Disposition",
							`attachment;filename*=UTF-8''${encodeURIComponent(path.split("/").at(-1) ?? "file")}`,
						);
					res.end(content);
					return;
				}
				res.setHeader("Content-Type", "application/json");
				res.end(
					JSON.stringify({
						path,
						size,
						binary,
						content: binary ? "" : content.toString("utf8"),
					}),
				);
			} catch (error) {
				res.statusCode = 400;
				res.setHeader("Content-Type", "application/json");
				res.end(
					JSON.stringify({
						error:
							error instanceof Error
								? error.message
								: "Repository request failed",
					}),
				);
			}
		},
	);
}
