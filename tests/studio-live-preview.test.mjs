import assert from "node:assert/strict";
import test from "node:test";
import { scanAdvancedBlocks } from "../src/components/organisms/affine-studio/live-preview/advanced-blocks.ts";

test("plain Markdown is left to the inline live-preview extensions", () => {
	assert.deepEqual(
		scanAdvancedBlocks(
			[
				"# Heading",
				"",
				"A **strong** paragraph with *emphasis*.",
				"",
				"- one",
				"- two",
			].join("\n"),
		),
		[],
	);
});

test("frontmatter becomes a properties block while fenced code and Inkbloom containers stay rich", () => {
	const source = [
		"---",
		"title: Live preview",
		"---",
		"",
		":::tip[提示]",
		"",
		"Container body with **Markdown**.",
		"",
		":::",
		"",
		"```mermaid",
		"flowchart LR",
		"  A --> B",
		"```",
	].join("\n");
	const blocks = scanAdvancedBlocks(source);
	assert.deepEqual(
		blocks.map((block) => block.kind),
		["properties", "container", "fence"],
	);
	assert.match(blocks[0].source, /title: Live preview/);
	assert.match(blocks[1].source, /:::tip/);
	assert.match(blocks[1].source, /\n\n/);
	assert.match(blocks[2].source, /```mermaid/);
	for (const block of blocks)
		assert.equal(source.slice(block.from, block.to), block.source);
});

test("inline Inkbloom extensions and MDX blocks are promoted to native previews", () => {
	const source = [
		"# MDX",
		"",
		'<Badge content="3" />',
		"",
		"See :spoiler[the ending] and $x^2$.",
		"",
		'::github{repo="owner/repo"}',
	].join("\n");
	const blocks = scanAdvancedBlocks(source);
	assert.equal(blocks.length, 3);
	assert.deepEqual(
		blocks.map((block) => block.kind),
		["container", "inline", "container"],
	);
	assert.match(blocks[0].source, /<Badge/);
	assert.match(blocks[1].source, /:spoiler/);
	assert.match(blocks[2].source, /::github/);
});

test("image widths, spoilers, audio readers and math stay inline previews", () => {
	const source = [
		'Before ![Inline image w-50%](/images/example.webp "Caption") after.',
		"",
		'See :spoiler[the ending], :audio-reader[Clip]{src="/assets/audio/Baka.wav"} and $x^2$.',
		"",
		"*[SSR]: Server-Side Rendering",
		"",
		"SSR uses an abbreviation.",
	].join("\n");
	const blocks = scanAdvancedBlocks(source);
	assert.deepEqual(
		blocks.map((block) => block.kind),
		["inline", "inline", "definition"],
	);
	assert.match(blocks[0].source, /w-50%/);
	assert.match(blocks[1].source, /:spoiler/);
	assert.match(blocks[2].source, /^\*\[SSR\]:/);
});

test("standalone, inline and caption-only images are owned by Inkbloom preview", () => {
	const source = [
		"![Plain image](/images/albums/AcgExample/07.webp)",
		"",
		'Before ![Inline image](/images/albums/AcgExample/08.webp "Caption") after.',
		"",
		"![Caption-only reference][photo]",
		"",
		"[photo]: /images/albums/AcgExample/09.webp",
	].join("\n");
	const blocks = scanAdvancedBlocks(source);
	assert.deepEqual(
		blocks.map((block) => block.kind),
		["inline", "inline", "container", "definition"],
	);
});

test("tables with images remain owned by the Atomic table widget", () => {
	const source = [
		"| Image | Note |",
		"| --- | --- |",
		"| ![Cell](/images/albums/AcgExample/01.webp) | inline |",
	].join("\n");
	assert.deepEqual(scanAdvancedBlocks(source), []);
});

test("GFM tables, task lists and common Markdown remain in Atomic inline preview", () => {
	const source = [
		"| Name | Value |",
		"| --- | --- |",
		"| one | **two** |",
		"",
		"- [ ] task",
		"- [x] done",
		"",
		"~~struck~~ ==highlighted== [link](https://example.com)",
	].join("\n");
	assert.deepEqual(scanAdvancedBlocks(source), []);
});

test("alerts, code-tree leaves, MDX expressions and lowercase HTML use native previews", () => {
	const source = [
		"> [!NOTE]",
		"> Native alert.",
		"",
		'@[code-tree title="Site" entry="siteConfig.ts"](/src/config)',
		"",
		"Two plus two is {2 + 2}.",
		"",
		"<details>",
		"<summary>More</summary>",
		"",
		"Body with a blank line.",
		"</details>",
	].join("\n");
	const blocks = scanAdvancedBlocks(source);
	assert.deepEqual(
		blocks.map((block) => block.kind),
		["container", "container", "inline", "container"],
	);
	assert.match(blocks[0].source, /> \[!NOTE\]/);
	assert.match(blocks[1].source, /@\[code-tree/);
	assert.match(blocks[2].source, /\{2 \+ 2\}/);
	assert.match(blocks[3].source, /<details>[\s\S]*<\/details>/);
});

test("content annotations and marker attributes stay native inline previews", () => {
	const source = [
		"A word with [+context].",
		"",
		"A ==highlighted phrase=={.primary} in a sentence.",
	].join("\n");
	const blocks = scanAdvancedBlocks(source);
	assert.deepEqual(
		blocks.map((block) => block.kind),
		["inline", "inline"],
	);
});

test("reference links, images and footnotes receive their hidden definition context", () => {
	const source = [
		"Read the [documentation][docs].",
		"",
		"![Local photograph][photo]",
		"",
		"A statement with a footnote[^note].",
		"",
		'[docs]: /about/ "Documentation"',
		"[photo]: /images/albums/AcgExample/08.webp",
		"[^note]: Supporting information for the statement.",
	].join("\n");
	const blocks = scanAdvancedBlocks(source);
	const references = blocks.filter(
		(block) =>
			block.kind !== "definition" &&
			/\[documentation\]\[docs\]|\[photo\]|\[\^note\]/.test(block.source),
	);
	assert.equal(references.length, 3);
	for (const block of references) {
		assert.equal(block.kind, "container");
		assert.match(block.previewSource, /\[docs\]: \/about\//);
		assert.match(block.previewSource, /\[photo\]: \/images\//);
		assert.match(block.previewSource, /\[\^note\]: Supporting/);
	}
	assert.equal(
		blocks.filter((block) => block.kind === "definition").length,
		3,
	);
});

test("smart punctuation is promoted to the native reading renderer", () => {
	const blocks = scanAdvancedBlocks(
		'"A quoted phrase" -- a pause --- and an ellipsis...',
	);
	assert.equal(blocks.length, 1);
	assert.equal(blocks[0].kind, "container");
	assert.match(blocks[0].source, /-- a pause ---/);
	assert.match(blocks[0].previewSource, /– a pause — and an ellipsis…/);
});

test("every advanced catalog example is detected or intentionally handled by Atomic", async () => {
	const { readFileSync } = await import("node:fs");
	const index = JSON.parse(
		readFileSync(
			new URL("../src/plugins/markdown/authoring-index.json", import.meta.url),
			"utf8",
		),
	);
	const atomicOrSourceOnly = new Set([
		"manifest:marker:0",
		"html:comment",
	]);
	const undetected = index.entries
		.filter((entry) =>
			[
				"inline",
				"containers",
				"media",
				"files",
				"html",
				"mdx",
				"code",
			].includes(entry.section),
		)
		.filter(
			(entry) =>
				!atomicOrSourceOnly.has(entry.id) &&
				scanAdvancedBlocks(entry.source).length === 0,
		)
		.map((entry) => entry.id);
	assert.deepEqual(undetected, []);
});
