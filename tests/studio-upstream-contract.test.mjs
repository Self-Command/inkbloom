import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const root = process.cwd();

function read(path) {
	return readFileSync(join(root, path), "utf8");
}

function loadTsModule(path, replacements = []) {
	let source = read(path);
	for (const [pattern, replacement] of replacements) {
		source = source.replace(pattern, replacement);
	}
	const output = ts.transpileModule(source, {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
		},
	}).outputText;
	const sandbox = { exports: {}, module: { exports: {} } };
	sandbox.exports = sandbox.module.exports;
	runInNewContext(output, sandbox);
	return sandbox.module.exports;
}

test("Studio view registry derives routes, navigation and labels", () => {
	const registry = loadTsModule(
		"src/components/organisms/affine-studio/studio-views.ts",
	);
	const views = registry.studioViews;
	const ids = views.map((view) => view.id);
	const segments = views
		.map((view) => view.segment)
		.filter((segment) => segment !== null);

	assert.equal(new Set(ids).size, ids.length, "view ids must be unique");
	assert.equal(
		new Set(segments).size,
		segments.length,
		"route segments must be unique",
	);
	assert.deepEqual(
		registry.studioNavigationViews.map((view) => view.id),
		views
			.filter((view) => view.navigation)
			.toSorted((left, right) => left.order - right.order)
			.map((view) => view.id),
		"navigation must be derived from the same descriptors",
	);
	assert.equal(
		registry.studioStaticRouteEntries().length,
		views.length,
		"every descriptor must emit exactly one route",
	);
	assert.equal(
		registry
			.studioStaticRouteEntries()
			.find((entry) => entry.props.view === "content")?.params.view,
		undefined,
		"the content view must remain the /studio/ root",
	);
	for (const view of views) {
		assert.ok(registry.isStudioView(view.id));
		assert.match(view.path, /^\/studio\//);
		for (const language of registry.STUDIO_VIEW_LANGUAGES)
			assert.ok(view.labels[language].trim(), `${view.id}:${language}`);
	}
	assert.equal(registry.isStudioView("not-a-view"), false);
	assert.equal(registry.studioViewForSegment(undefined)?.id, "content");
	assert.equal(
		registry.studioViewForSegment("definitely-not-a-view"),
		undefined,
	);

	const app = read("src/components/organisms/affine-studio/StudioApp.tsx");
	const page = read("src/pages/studio/[...view].astro");
	const renderers = read(
		"src/components/organisms/affine-studio/studio-view-renderers.tsx",
	);
	assert.match(app, /studioNavigationViews/);
	assert.match(app, /studioViewRenderers/);
	assert.doesNotMatch(app, /const navigation:\s*StudioView/);
	assert.match(page, /studioStaticRouteEntries/);
	assert.match(page, /isStudioView\(requestedView\)/);
	assert.doesNotMatch(
		page,
		/\[\s*undefined\s*,\s*['"]data['"]\s*,\s*['"]write['"]/,
	);
	assert.match(renderers, /Record<\s*StudioView\s*,\s*ComponentType/);
});

test("writable Studio modules point at real source files and exports", () => {
	const registry = loadTsModule(
		"src/components/organisms/affine-studio/studio-modules.ts",
		[
			[
				/^import Key from[^\n]+\n/m,
				"const Key = new Proxy({}, { get: (_target, property) => String(property) });\n",
			],
		],
	);
	for (const module of registry.studioModules) {
		const hasResolvedSource = module.sourcePaths.some((sourcePath) => {
			const concrete = sourcePath.split(" → ")[0].split("*")[0];
			return existsSync(join(root, concrete));
		});
		assert.ok(
			hasResolvedSource,
			`${module.id} has no resolvable source path: ${module.sourcePaths.join(", ")}`,
		);
	}
});

test("content collections and Studio content kinds have one-to-one coverage", () => {
	const collections = JSON.parse(
		read("src/integration/collections.manifest.json"),
	);
	const contentModels = loadTsModule(
		"src/components/organisms/affine-studio/content-models.ts",
		[
			[
				/^import Key from[^\n]+\n/m,
				"const Key = new Proxy({}, { get: (_target, property) => String(property) });\n",
			],
			[/^import type[\s\S]*?from "\.\/types";\n/m, ""],
		],
	);
	const covered = new Set(
		contentModels.studioContentKinds.map((kind) => kind.collection),
	);
	for (const collection of collections) {
		assert.ok(
			covered.has(collection.key),
			`Collection ${collection.key} has no Studio content kind`,
		);
	}
});

test("data workspace modules are backed by real exports", () => {
	const schemas = loadTsModule(
		"src/components/organisms/affine-studio/data-schemas.ts",
	);
	for (const module of schemas.studioDataModules) {
		const source = read(module.sourcePath);
		assert.ok(
			new RegExp(`export\\s+const\\s+${module.exportName}\\b`).test(source),
			`${module.id} source does not export ${module.exportName}`,
		);
	}
});
