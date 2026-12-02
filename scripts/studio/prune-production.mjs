import { readdir, readFile, unlink } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";

const root = resolve("dist");
const textExtensions = new Set([
	".css",
	".html",
	".js",
	".json",
	".mjs",
	".xml",
]);

async function walk(directory) {
	const entries = await readdir(directory, { withFileTypes: true });
	const files = [];
	for (const entry of entries) {
		const path = join(directory, entry.name);
		if (entry.isDirectory()) files.push(...(await walk(path)));
		else files.push(path);
	}
	return files;
}

function isStudioAsset(path, content) {
	const name = basename(path);
	if (path.includes(`${join(root, "_astro")}`) && name.startsWith("StudioApp."))
		return true;
	if (extname(path) !== ".css") return false;
	return (
		content.includes("--affine-background-primary-color") ||
		content.includes(".pl-file-inspector") ||
		content.includes(".as-librechat-host")
	);
}

const files = await walk(root);
const contents = new Map();
for (const file of files) {
	if (!textExtensions.has(extname(file))) continue;
	contents.set(file, await readFile(file, "utf8"));
}

const candidates = files.filter((file) =>
	isStudioAsset(file, contents.get(file) ?? ""),
);
if (candidates.length === 0) {
	console.log("[studio-prune] no development-only bundles found");
	process.exit(0);
}

const failures = [];
for (const candidate of candidates) {
	const name = basename(candidate);
	const referenced = [...contents].some(
		([file, source]) =>
			file !== candidate &&
			!candidates.includes(file) &&
			source.includes(name),
	);
	if (referenced) failures.push(name);
}

if (failures.length) {
	throw new Error(
		`[studio-prune] production pages reference development-only assets: ${failures.join(", ")}`,
	);
}

for (const candidate of candidates) await unlink(candidate);
console.log(
	`[studio-prune] removed ${candidates.length} development-only asset(s): ${candidates.map((file) => basename(file)).join(", ")}`,
);
