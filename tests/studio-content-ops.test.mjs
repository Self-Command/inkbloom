import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
	access,
	mkdir,
	mkdtemp,
	readFile,
	rm,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import {
	createStudioContentOperations,
	StudioContentError,
} from "../src/integration/studio-content-ops.ts";

async function fixture() {
	const root = await mkdtemp(join(tmpdir(), "inkbloom-content-ops-"));
	const file = join(root, "src", "content", "posts", "hello.md");
	await mkdir(dirname(file), { recursive: true });
	await writeFile(
		file,
		"---\ntitle: Hello\npublished: 2026-11-30T00:00:00.000Z\n---\n\n# Hello\n",
	);
	const publicFile = join(root, "public", "CNAME");
	await mkdir(dirname(publicFile), { recursive: true });
	await writeFile(publicFile, "blog.example\n");
	execFileSync("git", ["init", "-q"], { cwd: root });
	execFileSync("git", ["config", "user.email", "studio@example.invalid"], {
		cwd: root,
	});
	execFileSync("git", ["config", "user.name", "Studio Test"], { cwd: root });
	execFileSync("git", ["add", "."], { cwd: root });
	execFileSync("git", ["commit", "-qm", "fixture"], { cwd: root });
	const sha = execFileSync("git", ["rev-parse", "HEAD"], {
		cwd: root,
		encoding: "utf8",
	}).trim();
	return { root, file, sha };
}

test("history restore accepts extensionless text files under public", async () => {
	const { root, sha } = await fixture();
	const operations = createStudioContentOperations(root);
	const current = await operations.file("public/CNAME");
	assert.ok(current.sha256);
	await operations.write({
		path: "public/CNAME",
		content: "preview.example\n",
		expectedHash: current.sha256,
	});
	const preview = await operations.historyPreview({
		sha,
		path: "public/CNAME",
	});
	assert.equal(preview.content, "blog.example\n");
	assert.ok(preview.currentHash);
	await operations.restoreHistory({
		sha,
		path: "public/CNAME",
		expectedHash: preview.currentHash,
	});
	assert.equal(
		await readFile(join(root, "public", "CNAME"), "utf8"),
		"blog.example\n",
	);
});

test("creates all four content kinds with collection-appropriate templates", async () => {
	const { root } = await fixture();
	const operations = createStudioContentOperations(root);
	const kinds = ["post", "moment", "series", "page"];
	for (const kind of kinds) {
		const created = await operations.createContent({
			kind,
			title: `New ${kind}`,
			slug: `new-${kind}`,
		});
		assert.equal(created.kind, kind);
		const source = await readFile(join(root, created.path), "utf8");
		assert.match(source, /^---\n/);
		if (kind === "moment") {
			assert.doesNotMatch(source, /^#\s+/m);
			assert.match(source, /New moment/);
		}
		if (kind === "series") assert.match(source, /status: ongoing/);
		if (kind === "page") assert.doesNotMatch(source, /^#\s+/m);
		if (kind === "post") assert.match(source, /^# New post$/m);
	}
	await assert.rejects(
		operations.createContent({
			kind: "post",
			title: "Duplicate",
			slug: "new-post",
		}),
		(error) => error instanceof StudioContentError && error.status === 409,
	);
	await assert.rejects(
		operations.write({
			path: ".env",
			content: "SECRET=1",
			create: true,
		}),
		(error) => error instanceof StudioContentError && error.status === 403,
	);
	await assert.rejects(
		operations.write({
			path: "src/content/../secret.md",
			content: "nope",
			create: true,
		}),
		(error) => error instanceof StudioContentError && error.status === 400,
	);
});

test("renames, deletes and restores files through the recoverable trash", async () => {
	const { root } = await fixture();
	const operations = createStudioContentOperations(root);
	const path = "src/config/studio-test.md";
	await operations.write({ path, content: "# Test\n", create: true });
	const initial = await operations.file(path);
	assert.ok(initial.sha256);
	const renamed = `${dirname(path).replaceAll("\\", "/")}/studio-renamed.md`;
	await operations.rename({
		path,
		newPath: renamed,
		expectedHash: initial.sha256,
	});
	await assert.rejects(access(join(root, path)));
	await access(join(root, renamed));
	const renamedState = await operations.file(renamed);
	assert.ok(renamedState.sha256);
	await operations.delete({
		path: renamed,
		expectedHash: renamedState.sha256,
	});
	await assert.rejects(access(join(root, renamed)));
	const trash = await operations.trash();
	const entry = trash.find((item) => item.path === renamed);
	assert.ok(entry);
	await operations.restore(entry.id);
	await access(join(root, renamed));
	assert.equal(
		(await operations.trash()).some((item) => item.path === renamed),
		false,
	);
});

test("history preview and restore affect one file only", async () => {
	const { root, file, sha } = await fixture();
	const operations = createStudioContentOperations(root);
	const original = await operations.file("src/content/posts/hello.md");
	assert.ok(original.sha256);
	await operations.write({
		path: "src/content/posts/hello.md",
		expectedHash: original.sha256,
		content: "---\ntitle: Modified\n---\n\n# Modified\n",
	});
	const preview = await operations.historyPreview({
		sha,
		path: "src/content/posts/hello.md",
	});
	assert.match(preview.content, /# Hello/);
	assert.match(preview.currentContent ?? "", /# Modified/);
	assert.ok(preview.currentHash);
	await operations.restoreHistory({
		sha,
		path: "src/content/posts/hello.md",
		expectedHash: preview.currentHash,
	});
	assert.equal(await readFile(file, "utf8"), preview.content);
	await assert.rejects(
		operations.restoreHistory({
			sha,
			path: "src/content/posts/hello.md",
			expectedHash: preview.currentHash,
		}),
		(error) => error instanceof StudioContentError && error.status === 409,
	);
});

test("write requires the latest hash and rejects stale updates", async () => {
	const { root } = await fixture();
	const operations = createStudioContentOperations(root);
	const current = await operations.file("src/content/posts/hello.md");
	assert.ok(current.sha256);
	await operations.write({
		path: "src/content/posts/hello.md",
		content: "changed",
		expectedHash: current.sha256,
	});
	await assert.rejects(
		operations.write({
			path: "src/content/posts/hello.md",
			content: "stale",
			expectedHash: current.sha256,
		}),
		(error) => error instanceof StudioContentError && error.status === 409,
	);
	await rm(root, { recursive: true, force: true });
});
