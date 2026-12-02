import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(
	"src/components/organisms/affine-studio/studio-modules.ts",
	"utf8",
).replace(
	/^import Key from[^\n]+\n/m,
	"const Key = new Proxy({}, { get: (_target, property) => String(property) });\n",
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
const registry = sandbox.module.exports;

test("studio module registry is unique, complete and aligned with implemented writes", () => {
	const moduleCount = registry.studioModules.length;
	assert.ok(moduleCount > 0);
	assert.equal(registry.assertStudioModuleRegistry(), moduleCount);
	assert.equal(registry.StudioModuleRegistry.modules.length, moduleCount);
	assert.equal(
		registry.StudioModuleRegistry.surfaces.length,
		registry.studioModuleSurfaces.length,
	);
	assert.equal(
		registry.StudioModuleRegistry.statuses.length,
		registry.studioModuleStatuses.length,
	);

	const expected = [
		"posts",
		"moments",
		"series",
		"pages",
		"friends",
		"projects",
		"skills",
		"devices",
		"games",
		"timeline",
		"compass",
		"git-history",
		"albums",
		"anime",
		"categories",
		"tags",
		"search",
		"rss",
		"atom",
	];
	for (const id of expected)
		assert.ok(
			registry.studioModules.some((module) => module.id === id),
			`missing ${id}`,
		);

	for (const surface of registry.studioModuleSurfaces)
		assert.ok(
			registry.studioModules.some((module) => module.surface === surface),
			`empty surface ${surface}`,
		);

	for (const module of registry.studioModules) {
		assert.ok(module.labelKey, `${module.id} has no label key`);
		assert.ok(module.sourcePaths.length, `${module.id} has no source path`);
		assert.equal(
			module.readOnly,
			!(
				module.capabilities.create ||
				module.capabilities.update ||
				module.capabilities.delete
			),
			`${module.id} readOnly must agree with its write capabilities`,
		);
		if (module.capabilities.update) {
			assert.equal(module.capabilities.list, true, `${module.id} must list`);
			assert.equal(module.capabilities.read, true, `${module.id} must read`);
		}
	}
});
