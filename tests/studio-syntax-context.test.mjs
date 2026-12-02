import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
	auditInkbloomSyntax,
	buildSyntaxContext,
	estimateSyntaxTokens,
	syntaxKnowledgeSummary,
	workspaceSyntaxInstructions,
} from "../src/integration/studio-syntax-context.ts";

const manifest = JSON.parse(
	readFileSync(
		new URL("../src/plugins/markdown/manifest.json", import.meta.url),
		"utf8",
	),
);
const authoringIndex = JSON.parse(
	readFileSync(
		new URL("../src/plugins/markdown/authoring-index.json", import.meta.url),
		"utf8",
	),
);

test("the always-on index covers every manifest family and form", () => {
	const summary = syntaxKnowledgeSummary();
	assert.equal(summary.familyCount, manifest.syntaxes.length);
	assert.equal(summary.authoringExamples, 183);
	assert.equal(summary.authoringDigest, authoringIndex.digest);
	assert.equal(
		summary.formCount,
		manifest.syntaxes.reduce((count, syntax) => count + syntax.forms.length, 0),
	);
	const context = buildSyntaxContext({
		messages: [{ role: "user", content: "Continue the article." }],
	});
	assert.equal(context.alwaysFamilies.length, manifest.syntaxes.length);
	for (const syntax of manifest.syntaxes) {
		assert.match(context.prompt, new RegExp(`- ${syntax.id} —`));
		for (const form of syntax.forms) {
			assert.ok(
				context.prompt.includes(form.pattern.replace(/\s+/g, " ")),
				`missing form ${syntax.id}: ${form.pattern}`,
			);
		}
	}
	assert.match(context.prompt, /The concise index below is complete/);
	assert.match(context.prompt, new RegExp(summary.fingerprint));
	assert.match(context.prompt, /183 documented authoring examples/);
	for (const syntax of manifest.syntaxes) {
		for (let index = 0; index < syntax.forms.length; index++) {
			assert.ok(
				authoringIndex.entries.some(
					(entry) =>
						entry.manifestId === syntax.id && entry.manifestFormIndex === index,
				),
				`authoring index missing ${syntax.id}[${index}]`,
			);
		}
	}
});

test("existing syntax is auto-attached without sending every detailed card", () => {
	const context = buildSyntaxContext({
		messages: [{ role: "user", content: "Keep the current structure." }],
		document: {
			title: "Existing syntax",
			markdown: [
				":::tip[Keep]",
				"Existing note.",
				":::",
				"",
				"```mermaid",
				"flowchart LR",
				"  A --> B",
				"```",
				"",
				"[+detail]",
				"",
				"[+detail]:",
				"  Existing annotation.",
			].join("\n"),
		},
	});
	assert.deepEqual(
		new Set(context.autoAttachedFamilies),
		new Set(["admonition", "mermaid", "content-annotation"]),
	);
	assert.match(context.prompt, /\[AUTO-ATTACHED/);
	assert.ok(context.estimatedTokens < 4_000);
	assert.equal(estimateSyntaxTokens(context.prompt), context.estimatedTokens);
});

test("request retrieval resolves common Inkbloom authoring intents", () => {
	const bilibili = buildSyntaxContext({
		messages: [{ role: "user", content: "插入一个 B 站视频，并给出封面。" }],
	});
	assert.ok(bilibili.retrievedFamilies.includes("bilibili"));
	assert.match(bilibili.prompt, /\[RETRIEVED/);

	const warning = buildSyntaxContext({
		messages: [{ role: "user", content: "这里需要一个警告提示。" }],
	});
	assert.ok(warning.retrievedFamilies.includes("admonition"));

	const videoAndCode = buildSyntaxContext({
		messages: [
			{
				role: "user",
				content: "做一个 B 站视频，并加一个可折叠的说明，再插入代码块。",
			},
		],
	});
	assert.ok(videoAndCode.retrievedFamilies.includes("bilibili"));
	assert.ok(videoAndCode.retrievedFamilies.includes("collapse-panels"));
	assert.ok(videoAndCode.retrievedFamilies.includes("expressive-code"));
	assert.ok(videoAndCode.estimatedTokens < 4_000);
	assert.ok(videoAndCode.includedFamilies.length <= 7);
});

test("documented variants enter the retrieval index and relevant cards", () => {
	const context = buildSyntaxContext({
		messages: [
			{
				role: "user",
				content: "插入代码块，显示标题、行号，并允许折叠部分行。",
			},
		],
	});
	assert.ok(context.retrievedFamilies.includes("expressive-code"));
	assert.match(context.prompt, /Documented variants:/);
	assert.match(context.prompt, /showLineNumbers/);
});

test("unknown directives are rejected while known examples in code fences are ignored", () => {
	const source = [
		":::tip[Known]",
		"Body",
		":::",
		"",
		"```md",
		":::invented",
		"inside a literal fence",
		":::",
		"```",
		"",
		":::not-a-inkbloom-directive",
		"Blocked",
		":::",
		"",
		":made-up[inline]",
	].join("\n");
	const issues = auditInkbloomSyntax(source);
	assert.deepEqual(
		issues.map((issue) => issue.token),
		["not-a-inkbloom-directive", "made-up"],
	);
	for (const issue of issues)
		assert.match(issue.message, /Unsupported Inkbloom/);
});

test("normal Markdown and known extension examples pass syntax audit", () => {
	const source = [
		"# Heading",
		"",
		":::tip[提示]",
		"==高亮== and :spoiler[剧透]",
		":::",
		"",
		":::tabs",
		"- label: One",
		"  Content",
		":::",
		"",
		'::github{repo="owner/repo"}',
	].join("\n");
	assert.deepEqual(auditInkbloomSyntax(source), []);
});

test("workspace MCP instructions carry the complete authority and write contract", () => {
	const instructions = workspaceSyntaxInstructions();
	assert.match(instructions, /INKBLOOM SYNTAX AUTHORITY/);
	assert.match(instructions, /23 families \/ 34 declared forms/);
	assert.match(instructions, /WORKSPACE AUTHORING CONTRACT/);
	assert.match(instructions, /validate final Markdown before disk mutation/i);
	assert.match(
		instructions,
		new RegExp(
			`CANONICAL AUTHORING EXAMPLES · ${manifest.syntaxes.reduce((count, syntax) => count + syntax.forms.length, 0)}`,
		),
	);
	for (const syntax of manifest.syntaxes) {
		assert.match(instructions, new RegExp(`- ${syntax.id} —`));
		for (let index = 0; index < syntax.forms.length; index++) {
			const example = authoringIndex.entries.find(
				(entry) =>
					entry.manifestId === syntax.id && entry.manifestFormIndex === index,
			);
			assert.ok(example, `missing canonical example ${syntax.id}[${index}]`);
			assert.ok(
				instructions.includes(example.source.trimEnd()),
				`workspace instructions omitted ${syntax.id}[${index}]`,
			);
		}
	}
	assert.doesNotMatch(instructions, /:::: field-group\\n/);
	assert.match(instructions, /sourceHash/);
});
