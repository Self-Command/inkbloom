import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parse as parseYaml } from "yaml";
import { configMediaDescriptor } from "../src/components/organisms/affine-studio/config-media-schema.ts";
import { createStudioSiteConfig } from "../src/integration/studio-site-config.ts";

async function fixture() {
	const root = await mkdtemp(join(tmpdir(), "inkbloom-favicon-config-"));
	const contentRoot = join(root, "content");
	await mkdir(join(contentRoot, "config"), { recursive: true });
	const file = join(contentRoot, "config", "site.yaml");
	await writeFile(
		file,
		[
			'title: "Favicon fixture"',
			"favicon:",
			'  - src: "/logo/light.png"',
			"    theme: light",
			'    sizes: "32x32"',
			"    futureIconMetadata: keep-me",
			'  - src: "/logo/dark.png"',
			"    theme: dark",
			"",
		].join("\n"),
		"utf8",
	);
	const service = createStudioSiteConfig(root, {
		contentRoot,
		sync: async () => {},
	});
	return { file, service };
}

test("favicon entries load, write minimally and preserve future fields", async () => {
	assert.equal(configMediaDescriptor("site", "favicon[0].src")?.kind, "image");
	const { file, service } = await fixture();
	const site = (await service.load()).domains.find(
		(domain) => domain.id === "site",
	);
	assert.ok(site?.values);
	assert.equal(site.values.favicon.length, 2);
	await service.write({
		domain: "site",
		patch: {
			favicon: [
				{
					src: "/logo/light-updated.png",
					theme: "light",
					sizes: "32x32",
				},
				{
					src: "/logo/dark.png",
					theme: "dark",
					sizes: "16x16 32x32",
				},
			],
		},
		expectedHash: site.hash,
	});
	const parsed = parseYaml(await readFile(file, "utf8"));
	assert.equal(parsed.favicon.length, 2);
	assert.equal(parsed.favicon[0].src, "/logo/light-updated.png");
	assert.equal(parsed.favicon[0].futureIconMetadata, "keep-me");
	assert.equal(parsed.favicon[1].sizes, "16x16 32x32");
	assert.equal(parsed.title, "Favicon fixture");
});

test("invalid favicon paths and sizes fail without touching the YAML", async () => {
	const { file, service } = await fixture();
	const site = (await service.load()).domains.find(
		(domain) => domain.id === "site",
	);
	assert.ok(site);
	const before = await readFile(file, "utf8");
	await assert.rejects(
		service.write({
			domain: "site",
			patch: { favicon: [{ src: "javascript:alert(1)" }] },
			expectedHash: site.hash,
		}),
		/必须是本地路径或 HTTP\(S\) 地址/,
	);
	await assert.rejects(
		service.write({
			domain: "site",
			patch: { favicon: [{ src: "/logo/icon.png", sizes: "large" }] },
			expectedHash: site.hash,
		}),
		/必须是 any 或空格分隔的宽x高尺寸/,
	);
	assert.equal(await readFile(file, "utf8"), before);
});
