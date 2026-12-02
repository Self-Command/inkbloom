import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import {
	createStudioPublish,
	registerStudioPublish,
	StudioPublishError,
} from "../src/integration/studio-publish.ts";

const exec = promisify(execFile);

async function git(cwd, args) {
	return (
		await exec("git", ["-C", cwd, ...args], {
			encoding: "utf8",
			maxBuffer: 20_000_000,
		})
	).stdout;
}

async function setupRepository() {
	const root = await mkdtemp(join(tmpdir(), "inkbloom-publish-work-"));
	const remote = await mkdtemp(join(tmpdir(), "inkbloom-publish-remote-"));
	const other = await mkdtemp(join(tmpdir(), "inkbloom-publish-other-"));
	await git(root, ["init", "-b", "main"]);
	await git(root, ["config", "user.name", "Inkbloom Test"]);
	await git(root, ["config", "user.email", "inkbloom-test@example.invalid"]);
	await mkdir(join(root, "src", "content", "posts"), { recursive: true });
	await writeFile(
		join(root, "src", "content", "posts", "guide.md"),
		"# Guide\n\nOriginal body.\n",
	);
	await git(root, ["add", "src/content/posts/guide.md"]);
	await git(root, ["commit", "-m", "docs: add guide"]);
	await mkdir(remote, { recursive: true });
	await git(remote, ["init", "--bare"]);
	await git(root, ["remote", "add", "origin", pathToFileURL(remote).href]);
	return { root, remote, other };
}

async function cloneRemote(remote, target) {
	await rm(target, { recursive: true, force: true });
	await exec("git", ["clone", pathToFileURL(remote).href, target], {
		encoding: "utf8",
	});
	await git(target, ["config", "user.name", "Remote Test"]);
	await git(target, ["config", "user.email", "remote-test@example.invalid"]);
}

test("publish service writes selected content, commits only selected paths, and pushes without force", async () => {
	const { root, remote, other } = await setupRepository();
	const service = createStudioPublish(root);
	try {
		const initial = await service.status();
		assert.equal(initial.clean, true);
		assert.equal(initial.branch, "main");
		assert.match(initial.remote, /inkbloom-publish-remote-/);

		const guide = await service.readFile("src/content/posts/guide.md");
		assert.equal(guide.exists, true);
		await assert.rejects(
			service.write({
				path: "src/content/posts/guide.md",
				content: "# Stale\n",
				expectedHash: "stale",
			}),
			(error) =>
				error instanceof StudioPublishError && error.code === "hash-conflict",
		);
		const written = await service.write({
			path: "src/content/posts/guide.md",
			content: "# Guide\n\nUpdated body.\n",
			expectedHash: guide.sha256,
		});
		assert.equal(written.created, false);
		assert.equal(written.status.clean, false);

		await writeFile(
			join(root, "src", "content", "posts", "unselected.md"),
			"# Unselected\n",
		);
		await git(root, ["add", "src/content/posts/unselected.md"]);
		const beforeCommit = await service.status();
		assert.equal(beforeCommit.files.length, 2);
		const committed = await service.commit({
			message: "docs: update guide only",
			paths: ["src/content/posts/guide.md"],
			expectedHead: beforeCommit.head,
		});
		assert.equal(committed.files.length, 1);
		const commitFiles = (
			await git(root, ["show", "--name-only", "--format=", committed.sha])
		)
			.trim()
			.split(/\r?\n/)
			.filter(Boolean);
		assert.deepEqual(commitFiles, ["src/content/posts/guide.md"]);
		const afterCommit = await service.status();
		assert.equal(
			afterCommit.files
				.map((file) => file.path)
				.includes("src/content/posts/unselected.md"),
			true,
		);
		assert.equal(
			(await git(root, ["diff", "--cached", "--name-only"]))
				.trim()
				.split(/\r?\n/)
				.filter(Boolean)
				.includes("src/content/posts/unselected.md"),
			true,
		);

		await assert.rejects(
			service.push({ expectedHead: afterCommit.head }),
			(error) =>
				error instanceof StudioPublishError &&
				error.code === "upstream-missing",
		);
		const pushed = await service.push({
			expectedHead: afterCommit.head,
			setUpstream: true,
		});
		assert.match(pushed.output, /main|upstream/i);
		assert.equal(
			(await git(remote, ["rev-parse", "main"])).trim(),
			afterCommit.head,
		);

		await cloneRemote(remote, other);
		await writeFile(
			join(other, "src", "content", "posts", "remote.md"),
			"# Remote change\n",
		);
		await git(other, ["add", "src/content/posts/remote.md"]);
		await git(other, ["commit", "-m", "docs: remote divergence"]);
		await git(other, ["push", "origin", "main"]);

		const currentGuide = await service.readFile("src/content/posts/guide.md");
		await service.write({
			path: "src/content/posts/guide.md",
			content: "# Guide\n\nLocal divergence.\n",
			expectedHash: currentGuide.sha256,
		});
		const local = await service.commit({
			message: "docs: local divergence",
			paths: ["src/content/posts/guide.md"],
			expectedHead: (await service.status()).head,
		});
		await assert.rejects(
			service.push({ expectedHead: local.status.head }),
			/non-fast-forward|fetch first|rejected/i,
		);
	} finally {
		await rm(root, { recursive: true, force: true });
		await rm(remote, { recursive: true, force: true });
		await rm(other, { recursive: true, force: true });
	}
});

test("publish service rejects secrets and stale head before commit", async () => {
	const { root } = await setupRepository();
	const service = createStudioPublish(root);
	try {
		await assert.rejects(
			service.write({
				path: ".env.local",
				content: "SECRET=1\n",
			}),
			(error) =>
				error instanceof StudioPublishError &&
				error.code === "write-path-denied",
		);
		const status = await service.status();
		await assert.rejects(
			service.commit({
				message: "docs: stale",
				paths: ["src/content/posts/guide.md"],
				expectedHead: "0".repeat(40),
			}),
			(error) =>
				error instanceof StudioPublishError && error.code === "head-conflict",
		);
		assert.equal(status.files.length, 0);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

test("publish middleware is mounted at the publishing prefix and stays loopback-only", async () => {
	const { root } = await setupRepository();
	let mounted = "";
	let handler;
	const server = {
		config: { base: "" },
		middlewares: {
			use(path, middleware) {
				mounted = path;
				handler = middleware;
			},
		},
	};
	registerStudioPublish(server, root);
	assert.equal(mounted, "/__studio/publish/");

	const invoke = (method, url, headers = {}) =>
		new Promise((resolve) => {
			const response = {
				statusCode: 0,
				headers: {},
				setHeader(name, value) {
					this.headers[name] = value;
				},
				end(body) {
					resolve({
						statusCode: this.statusCode,
						headers: this.headers,
						body: JSON.parse(String(body)),
					});
				},
			};
			Promise.resolve(
				handler({ method, url, headers }, response, () => {
					throw new Error("handler called next");
				}),
			).catch((error) => {
				throw error;
			});
		});

	const status = await invoke("GET", "/status/", {
		host: "127.0.0.1:4321",
	});
	assert.equal(status.statusCode, 200);
	assert.equal(status.body.branch, "main");

	const denied = await invoke("GET", "/status/", {
		host: "attacker.example:4321",
	});
	assert.equal(denied.statusCode, 403);
	await rm(root, { recursive: true, force: true });
});
