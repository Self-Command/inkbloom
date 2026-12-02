import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
	createStudioData,
	StudioDataError,
} from "../src/integration/studio-data.ts";
import {
	studioDataModuleIds,
	studioDataModules,
} from "../src/components/organisms/affine-studio/data-schemas.ts";

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));

async function fixture() {
	const root = await mkdtemp(join(tmpdir(), "inkbloom-studio-data-"));
	for (const definition of studioDataModules) {
		const destination = join(root, ...definition.sourcePath.split("/"));
		await mkdir(dirname(destination), { recursive: true });
		await writeFile(
			destination,
			await readFile(
				join(repositoryRoot, ...definition.sourcePath.split("/")),
				"utf8",
			),
			"utf8",
		);
	}
	return root;
}

test("data service loads every fixed Inkbloom data module with fields and hashes", async () => {
	const root = await fixture();
	const modules = await createStudioData(root).load();
	assert.deepEqual(
		modules.map((module) => module.id),
		studioDataModuleIds,
	);
	for (const module of modules) {
		assert.match(module.hash, /^[a-f0-9]{64}$/);
		assert.ok(module.items.length > 0);
		assert.ok(module.fields.length > 0);
		assert.equal(
			module.sourcePath,
			`src/data/${module.id}.ts`,
		);
	}
});

test("AST write changes only the data initializer and preserves imports, types and functions", async () => {
	const root = await fixture();
	const service = createStudioData(root);
	const projects = (await service.load()).find(
		(module) => module.id === "projects",
	);
	assert.ok(projects);
	const original = await readFile(
		join(root, "src", "data", "projects.ts"),
		"utf8",
	);
	const nextItems = structuredClone(projects.items);
	nextItems[0].title = "Inkbloom Studio";
	const result = await service.write({
		id: "projects",
		items: nextItems,
		expectedHash: projects.hash,
	});
	const after = await readFile(
		join(root, "src", "data", "projects.ts"),
		"utf8",
	);
	assert.equal(result.items[0].title, "Inkbloom Studio");
	assert.match(after, /import type \{ ProjectItem \}/);
	assert.match(after, /export function getProjectsList\(\): ProjectItem\[\]/);
	assert.match(after, /项目页数据源（纯内容）/);
	const marker = "export const projectsData: ProjectItem[] = ";
	assert.equal(after.slice(0, after.indexOf(marker)), original.slice(0, original.indexOf(marker)));
	assert.match(after, /"title": "Inkbloom Studio"/);
	assert.notEqual(result.hash, projects.hash);
});

test("an entire dataset can be cleared and saved as an empty array", async () => {
	const root = await fixture();
	const service = createStudioData(root);
	const friends = (await service.load()).find(
		(module) => module.id === "friends",
	);
	assert.ok(friends);
	const result = await service.write({
		id: "friends",
		items: [],
		expectedHash: friends.hash,
	});
	assert.deepEqual(result.items, []);
	const after = await readFile(
		join(root, "src", "data", "friends.ts"),
		"utf8",
	);
	assert.match(after, /export const friendsData: FriendItem\[\] = \[\]/);
	const reloaded = (await service.load()).find(
		(module) => module.id === "friends",
	);
	assert.ok(reloaded);
	assert.deepEqual(reloaded.items, []);
	assert.equal(reloaded.hash, result.hash);
});

test("anime and music local datasets are editable through the same AST contract", async () => {
	const root = await fixture();
	const service = createStudioData(root);
	const loaded = await service.load();
	const anime = loaded.find((module) => module.id === "anime");
	const music = loaded.find((module) => module.id === "music");
	assert.ok(anime);
	assert.ok(music);
	const nextAnime = structuredClone(anime.items);
	nextAnime[0].title = "Anime Edited";
	const animeResult = await service.write({
		id: "anime",
		items: nextAnime,
		expectedHash: anime.hash,
	});
	assert.equal(animeResult.items[0].title, "Anime Edited");
	assert.match(
		await readFile(join(root, "src", "data", "anime.ts"), "utf8"),
		/"title": "Anime Edited"/,
	);
	const nextMusic = structuredClone(music.items);
	nextMusic[0].title = "Track Edited";
	const musicResult = await service.write({
		id: "music",
		items: nextMusic,
		expectedHash: music.hash,
	});
	assert.equal(musicResult.items[0].title, "Track Edited");
	assert.match(
		await readFile(join(root, "src", "data", "music.ts"), "utf8"),
		/"title": "Track Edited"/,
	);
});

test("schema validation rejects invalid or duplicate entries without changing the file", async () => {
	const root = await fixture();
	const service = createStudioData(root);
	const projects = (await service.load()).find(
		(module) => module.id === "projects",
	);
	assert.ok(projects);
	const file = join(root, "src", "data", "projects.ts");
	const before = await readFile(file, "utf8");
	const missingTitle = structuredClone(projects.items);
	delete missingTitle[0].title;
	await assert.rejects(
		service.write({
			id: "projects",
			items: missingTitle,
			expectedHash: projects.hash,
		}),
		(error) =>
			error instanceof StudioDataError && error.code === "invalid-data",
	);
	const duplicate = structuredClone(projects.items);
	duplicate[1].key = duplicate[0].key;
	await assert.rejects(
		service.write({
			id: "projects",
			items: duplicate,
			expectedHash: projects.hash,
		}),
		/Duplicate key/,
	);
	assert.equal(await readFile(file, "utf8"), before);
});

test("hash conflicts, unknown modules and prototype keys are rejected", async () => {
	const root = await fixture();
	const service = createStudioData(root);
	const friends = (await service.load()).find(
		(module) => module.id === "friends",
	);
	assert.ok(friends);
	await assert.rejects(
		service.write({
			id: "friends",
			items: friends.items,
			expectedHash: "0".repeat(64),
		}),
		(error) =>
			error instanceof StudioDataError && error.code === "hash-conflict",
	);
	await assert.rejects(
		service.write({
			id: "../../.env",
			items: friends.items,
			expectedHash: friends.hash,
		}),
		(error) =>
			error instanceof StudioDataError && error.code === "invalid-module",
	);
	const polluted = structuredClone(friends.items);
	Object.defineProperty(polluted[0], "__proto__", {
		value: { admin: true },
		enumerable: true,
		configurable: true,
		writable: true,
	});
	await assert.rejects(
		service.write({
			id: "friends",
			items: polluted,
			expectedHash: friends.hash,
		}),
		/forbidden/,
	);
});

test("unknown fields survive a round trip so future Inkbloom schema additions are not destroyed", async () => {
	const root = await fixture();
	const service = createStudioData(root);
	const skills = (await service.load()).find(
		(module) => module.id === "skills",
	);
	assert.ok(skills);
	const next = structuredClone(skills.items);
	next[0].futureField = { enabled: true, note: "kept" };
	const written = await service.write({
		id: "skills",
		items: next,
		expectedHash: skills.hash,
	});
	const reloaded = (await service.load()).find(
		(module) => module.id === "skills",
	);
	assert.ok(reloaded);
	assert.deepEqual(reloaded.items[0].futureField, {
		enabled: true,
		note: "kept",
	});
	assert.equal(written.items[0].futureField.note, "kept");
});
