import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const root = process.cwd();

function loadRegistry() {
	const source = readFileSync(
		join(root, "src/components/organisms/affine-studio/studio-views.ts"),
		"utf8",
	);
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

test("every Studio view descriptor is complete and routable", () => {
	const registry = loadRegistry();
	const required = [
		"content",
		"write",
		"data",
		"ai",
		"files",
		"history",
		"settings",
	];
	for (const id of required) assert.ok(registry.isStudioView(id), id);
	for (const view of registry.studioViews) {
		assert.ok(view.id);
		assert.ok(view.icon);
		assert.equal(view.path, registry.studioViewPath(view.id));
		assert.ok(view.navigation);
		assert.ok(view.order > 0);
		for (const language of registry.STUDIO_VIEW_LANGUAGES)
			assert.ok(view.labels[language].trim(), `${view.id}:${language}`);
	}
});

test("labels follow site language aliases and fall back safely", () => {
	const registry = loadRegistry();
	assert.equal(registry.studioViewLabel("content", "zh-CN"), "内容");
	assert.equal(registry.studioViewLabel("content", "zh-TW"), "內容");
	assert.equal(registry.studioViewLabel("history", "ja-JP"), "履歴");
	assert.equal(
		registry.studioViewLabel("settings", "unknown-locale"),
		"Settings",
	);
});

test("route segments resolve without silently falling back", () => {
	const registry = loadRegistry();
	assert.equal(registry.studioViewForSegment(undefined)?.id, "content");
	assert.equal(registry.studioViewForSegment("write")?.id, "write");
	assert.equal(registry.studioViewForSegment("ai")?.id, "ai");
	assert.equal(registry.studioViewForSegment("missing"), undefined);
	assert.throws(() => registry.getStudioView("missing"), /Unknown Studio view/);
});

test("static route entries and navigation have no duplicates", () => {
	const registry = loadRegistry();
	const routes = registry.studioStaticRouteEntries();
	assert.equal(
		new Set(routes.map((entry) => entry.props.view)).size,
		routes.length,
	);
	assert.equal(
		new Set(
			routes
				.map((entry) => entry.params.view)
				.filter((segment) => segment !== undefined),
		).size,
		routes.length - 1,
	);
	const navigationIds = registry.studioNavigationViews.map((view) => view.id);
	assert.equal(new Set(navigationIds).size, navigationIds.length);
	assert.deepEqual(
		navigationIds,
		registry.studioViews
			.filter((view) => view.navigation)
			.toSorted((left, right) => left.order - right.order)
			.map((view) => view.id),
	);
});
