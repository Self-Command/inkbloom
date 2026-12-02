import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const manifest = JSON.parse(
	readFileSync("src/plugins/markdown/manifest.json", "utf8"),
);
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

const catalog = loadTs(catalogSource, [
	[
		/^import manifest from[^\n]+\n/m,
		`const manifest=${JSON.stringify(manifest)};\n`,
	],
]);
const localization = loadTs(localizationSource);
const cjk = /[\u3400-\u9fff]/u;

test("every live syntax entry keeps a Chinese presentation contract", () => {
	assert.ok(catalog.syntaxCatalog.length > 0);
	assert.ok(
		localization.chineseSyntaxNameCount <= catalog.syntaxCatalog.length,
		"localized names cannot exceed the live catalog",
	);
	for (const entry of catalog.syntaxCatalog) {
		assert.match(
			localization.syntaxDisplayName(entry, "zh_CN"),
			cjk,
			`${entry.id} name is not Chinese`,
		);
		assert.match(
			localization.syntaxDisplayDescription(entry, "zh_CN"),
			cjk,
			`${entry.id} description is not Chinese`,
		);
		assert.ok(
			localization.syntaxSourceForLang(entry, "zh_CN").trim(),
			`${entry.id} has no preview/insertion source`,
		);
		if (localization.hasCuratedChineseSyntaxName(entry)) {
			assert.match(
				localization.syntaxSourceForLang(entry, "zh_CN"),
				cjk,
				`${entry.id} curated example has no Chinese prose`,
			);
		}
		if (entry.previewNotes) {
			assert.match(
				localization.syntaxDisplayNotes(entry, "zh_CN"),
				cjk,
				`${entry.id} preview note is not Chinese`,
			);
		}
	}
});
