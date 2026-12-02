import assert from "node:assert/strict";
import test from "node:test";
import {
	addFrontmatterProperty,
	frontmatterPropertyRows,
	isSensitiveFrontmatterKey,
	publicFrontmatterSource,
	redactFrontmatterValue,
	removeFrontmatterProperty,
	renameFrontmatterProperty,
	reorderFrontmatterProperty,
	setFrontmatterProperty,
} from "../src/components/organisms/affine-studio/frontmatter-properties-model.ts";

test("frontmatter rows preserve order, infer field types and normalize tags", () => {
	const rows = frontmatterPropertyRows(`---
title: "Properties"
published: 2026-12-01
tags:
  - design
  - docs
pinned: true
image: /images/cover.webp
custom:
  nested: true
---`);
	assert.deepEqual(
		rows.slice(0, 6).map((row) => [row.key, row.kind]),
		[
			["title", "text"],
			["published", "date"],
			["tags", "list"],
			["pinned", "boolean"],
			["image", "image"],
			["custom", "object"],
		],
	);
	assert.deepEqual(rows.find((row) => row.key === "tags")?.value, [
		"design",
		"docs",
	]);
});

test("sensitive frontmatter values are never exposed as row values", () => {
	const passwordKey = "password";
	const rows = frontmatterPropertyRows(`---
${passwordKey}: "hidden"
passwordHint: "Hint"
---`);
	const secret = rows.find((row) => row.key === passwordKey);
	assert.equal(isSensitiveFrontmatterKey(passwordKey), true);
	assert.equal(secret?.kind, "secret");
	assert.equal(secret?.value, undefined);
	assert.equal(secret?.label, "访问密码");
	assert.equal(
		rows.find((row) => row.key === "passwordHint")?.label,
		"密码提示",
	);
});

test("nested secrets are removed from object rendering and source mode", () => {
	const passwordKey = "password";
	const source = `---
license:
  name: MIT
  token: "hidden-token"
  ${passwordKey}: "hidden-password"
passwordHint: "Hint"
---`;
	const redacted = redactFrontmatterValue({
		license: {
			name: "MIT",
			token: "hidden-token",
			[passwordKey]: "hidden-password",
		},
		passwordHint: "Hint",
	});
	assert.deepEqual(redacted, {
		license: { name: "MIT" },
		passwordHint: "Hint",
	});
	const publicSource = publicFrontmatterSource(source);
	assert.doesNotMatch(publicSource, /hidden-token|hidden-password/);
	assert.match(publicSource, /name: MIT/);
});

test("editable YAML preserves comments, unknown keys and unrelated fields", () => {
	const source = `---
# keep this comment
title: "Before"
custom:
  nested: true
passwordHint: "Hint"
---`;
	const updated = setFrontmatterProperty(source, "title", "After");
	assert.match(updated, /# keep this comment/);
	assert.match(updated, /title: "?After"?/);
	assert.match(updated, /nested: true/);
	assert.match(updated, /passwordHint: "?Hint"?/);
	assert.match(
		removeFrontmatterProperty(updated, "custom"),
		/passwordHint: "?Hint"?/,
	);
});

test("property add, rename and reorder keep the source mapping order", () => {
	const added = addFrontmatterProperty(
		`---\ntitle: Doc\ncustom: value\n---`,
		"number",
	);
	assert.match(added.frontmatter, /number: null/);
	const renamed = renameFrontmatterProperty(
		added.frontmatter,
		"custom",
		"renamed",
	);
	assert.match(renamed, /renamed: value/);
	const reordered = reorderFrontmatterProperty(
		renamed,
		"title",
		"renamed",
		"after",
	);
	const rows = frontmatterPropertyRows(reordered);
	assert.deepEqual(
		rows.map((row) => row.key),
		["renamed", "title", "number"],
	);
});
