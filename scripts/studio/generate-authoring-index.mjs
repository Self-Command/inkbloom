#!/usr/bin/env node

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const catalogPath =
	"src/components/organisms/affine-studio/syntax-catalog.ts";
const manifestPath = "src/plugins/markdown/manifest.json";
const outputPath = "src/plugins/markdown/authoring-index.json";
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const source = readFileSync(catalogPath, "utf8");
const compiled = ts.transpileModule(
	source.replace(
		/^import manifest from[^\n]+\n/m,
		`const manifest=${JSON.stringify(manifest)};\n`,
	),
	{
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
		},
	},
);
if (compiled.diagnostics?.length)
	throw new Error(
		compiled.diagnostics.map((item) => item.messageText).join("\n"),
	);
const context = {
	exports: {},
	module: { exports: {} },
	console,
};
runInNewContext(compiled.outputText, context);
const catalog = context.exports.syntaxCatalog ?? context.module.exports.syntaxCatalog;
if (!Array.isArray(catalog))
	throw new Error("The syntax catalog did not export an array");

const entries = catalog.map((entry) => ({
	id: entry.id,
	name: entry.name,
	description: entry.description,
	section: entry.section,
	source: entry.source,
	format: entry.format,
	manifestId: entry.manifestId,
	manifestFormIndex: entry.manifestFormIndex ?? null,
	supportedPreview: entry.supportedPreview,
}));
const digest = createHash("sha256")
	.update(JSON.stringify(entries))
	.digest("hex")
	.slice(0, 16);
const output = {
	schema: 1,
	manifestSchema: manifest.schema,
	digest,
	counts: {
		entries: entries.length,
		families: manifest.syntaxes.length,
		manifestForms: manifest.syntaxes.reduce(
			(count, syntax) => count + syntax.forms.length,
			0,
		),
	},
	entries,
};
writeFileSync(outputPath, `${JSON.stringify(output, null, "\t")}\n`);
console.log(
	`Wrote ${entries.length} authoring examples (${output.counts.manifestForms} manifest forms) to ${outputPath}`,
);
