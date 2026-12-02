import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const studioRoot = "src/components/organisms/affine-studio";

function sourceFiles(directory) {
	return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
		const path = join(directory, entry.name);
		if (entry.isDirectory()) return sourceFiles(path);
		return /\.(?:ts|tsx)$/.test(entry.name) ? [path] : [];
	});
}

test("the writing desk never follows the public site language", () => {
	const violations = sourceFiles(studioRoot).filter((file) => {
		if (file.endsWith("studio-locale.ts")) return false;
		const source = readFileSync(file, "utf8");
		return source.includes("siteConfig.lang");
	});
	assert.deepEqual(violations, []);
});

test("writing-desk copy comes from the fixed Chinese translator", () => {
	const violations = sourceFiles(studioRoot).filter((file) => {
		if (file.endsWith("studio-locale.ts")) return false;
		return readFileSync(file, "utf8").includes('from "@i18n/translation"');
	});
	assert.deepEqual(violations, []);
});
