import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const catalogSource = readFileSync(
	"src/components/organisms/affine-studio/syntax-catalog.ts",
	"utf8",
);
const localizationSource = readFileSync(
	"src/components/organisms/affine-studio/syntax-localization.ts",
	"utf8",
);

function loadTs(source, replacements = []) {
	let compiled = source;
	for (const [pattern, value] of replacements)
		compiled = compiled.replace(pattern, value);
	const output = ts.transpileModule(compiled, {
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

const futureManifest = {
	schema: 1,
	stylesheetPacks: [],
	syntaxes: [
		{
			id: "future-container",
			name: "Future Container",
			status: "stable",
			category: "container",
			source: "inkbloom",
			summary: "A future container supplied by the upstream manifest.",
			forms: [
				{
					kind: "directive",
					pattern: ":::future",
					example: ":::future\n未来内容\n:::",
				},
				{
					kind: "fence",
					pattern: "```future",
					example: "```future\n未来内容\n```",
				},
			],
			implementation: ["src/plugins/markdown/future.mjs"],
		},
		{
			id: "future-media",
			name: "Future Media",
			status: "stable",
			category: "leaf-directive",
			source: "inkbloom",
			summary: "A future media directive supplied by the upstream manifest.",
			forms: [
				{
					kind: "leaf",
					pattern: "::future-media",
					example: '::future-media{src="/future.mp4"}',
				},
			],
			implementation: ["src/plugins/markdown/future-media.mjs"],
		},
		{
			id: "future-files",
			name: "Future Files",
			status: "stable",
			category: "container",
			studioSection: "files",
			source: "inkbloom",
			summary: "A future file container supplied by the upstream manifest.",
			forms: [
				{
					kind: "directive",
					pattern: ":::future-files",
					example: ":::future-files\nsrc/\n:::",
				},
			],
			implementation: ["src/plugins/markdown/future-files.mjs"],
		},
	],
};

const catalog = loadTs(catalogSource, [
	[
		/^import manifest from[^\n]+\n/m,
		`const manifest=${JSON.stringify(futureManifest)};\n`,
	],
]);
const localization = loadTs(localizationSource);

test("a future manifest family and form extend the catalog without Studio edits", () => {
	const entries = catalog.syntaxCatalog.filter((entry) =>
		entry.id.startsWith("manifest:"),
	);
	assert.equal(
		entries.map((entry) => entry.id).join(","),
		[
			"manifest:future-container:0",
			"manifest:future-container:1",
			"manifest:future-media:0",
			"manifest:future-files:0",
		].join(","),
	);
	assert.equal(
		entries.find((entry) => entry.id === "manifest:future-container:0").section,
		"containers",
	);
	assert.equal(
		entries.find((entry) => entry.id === "manifest:future-media:0").section,
		"media",
	);
	assert.equal(
		entries.find((entry) => entry.id === "manifest:future-files:0").section,
		"files",
	);
});

test("future manifest entries receive safe Chinese fallbacks", () => {
	for (const entry of catalog.syntaxCatalog.filter((item) =>
		item.id.startsWith("manifest:future-"),
	)) {
		assert.match(
			localization.syntaxDisplayName(entry, "zh_CN"),
			/[\u3400-\u9fff]/u,
		);
		assert.match(
			localization.syntaxDisplayDescription(entry, "zh_CN"),
			/[\u3400-\u9fff]/u,
		);
		assert.equal(
			localization.syntaxSourceForLang(entry, "zh_CN"),
			entry.source,
		);
	}
});

test("catalog coverage and counts derive from the live manifest", () => {
	const summary = catalog.assertSyntaxCatalogCoverage();
	assert.equal(summary.manifestFamilies, futureManifest.syntaxes.length);
	assert.equal(
		summary.manifestForms,
		futureManifest.syntaxes.reduce(
			(count, syntax) => count + syntax.forms.length,
			0,
		),
	);
	assert.ok(summary.entries > summary.manifestForms);
});
