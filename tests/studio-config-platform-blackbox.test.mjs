import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parse as parseYaml } from "yaml";
import {
	extractUnknownConfigFields,
} from "../src/components/organisms/affine-studio/site-config-model.ts";
import {
	configMediaAccept,
	configMediaDescriptor,
	configMediaKind,
} from "../src/components/organisms/affine-studio/config-media-schema.ts";
import {
	createStudioSiteConfig,
	StudioSiteConfigError,
} from "../src/integration/studio-site-config.ts";

async function fixture() {
	const root = await mkdtemp(join(tmpdir(), "inkbloom-config-platform-blackbox-"));
	const contentRoot = join(root, "content");
	await mkdir(join(contentRoot, "config"), { recursive: true });
	await writeFile(
		join(contentRoot, "config", "site.yaml"),
		[
			"# Upstream comment must survive",
			'site: "https://example.com"',
			'title: "Loaded from YAML"',
			"futureFeature:",
			"  nested: true",
			"themeColor:",
			"  hue: 211",
			"  fixed: false",
			"",
		].join("\n"),
		"utf8",
	);
	await writeFile(
		join(contentRoot, "config", "profile.yaml"),
		[
			'name: "Loaded writer"',
			'bio: "Profile bio"',
			"links:",
			"  - name: GitHub",
			"    url: https://github.com/example",
			"    futureProviderIcon: octocat",
			"",
		].join("\n"),
		"utf8",
	);
	let syncs = 0;
	const service = createStudioSiteConfig(root, {
		contentRoot,
		sync: async () => {
			syncs += 1;
		},
	});
	return { contentRoot, service, syncs: () => syncs };
}

test("load exposes parsed override values rather than only file hashes", async () => {
	const { service } = await fixture();
	const snapshot = await service.load();
	const site = snapshot.domains.find((domain) => domain.id === "site");
	const profile = snapshot.domains.find((domain) => domain.id === "profile");
	assert.ok(site);
	assert.ok(profile);
	assert.equal(site.values?.title, "Loaded from YAML");
	assert.equal(site.values?.futureFeature && typeof site.values.futureFeature, "object");
	assert.equal(profile.values?.name, "Loaded writer");
});

test("unknown nested keys are preserved when a known nested value changes", async () => {
	const { service, contentRoot } = await fixture();
	const site = (await service.load()).domains.find(
		(domain) => domain.id === "site",
	);
	assert.ok(site);
	await service.write({
		domain: "site",
		patch: { themeColor: { hue: 144 } },
		expectedHash: site.hash,
	});
	const parsed = parseYaml(
		await readFile(join(contentRoot, "config", "site.yaml"), "utf8"),
	);
	assert.equal(parsed.themeColor.hue, 144);
	assert.equal(parsed.themeColor.fixed, false);
	assert.deepEqual(parsed.futureFeature, { nested: true });
});

test("unknown fields on array entries survive an upstream-compatible array replacement", async () => {
	const { service, contentRoot } = await fixture();
	const profile = (await service.load()).domains.find(
		(domain) => domain.id === "profile",
	);
	assert.ok(profile);
	await service.write({
		domain: "profile",
		patch: {
			links: [
				{
					name: "GitHub",
					url: "https://github.com/example",
				},
				{
					name: "New link",
					url: "https://example.net",
				},
			],
		},
		expectedHash: profile.hash,
	});
	const parsed = parseYaml(
		await readFile(join(contentRoot, "config", "profile.yaml"), "utf8"),
	);
	assert.equal(parsed.links[0].futureProviderIcon, "octocat");
});

test("unknown field extraction never invents values and remains prototype-safe", () => {
	assert.deepEqual(
		extractUnknownConfigFields(
			{ known: 1, future: { nested: true } },
			{ known: 1 },
		),
		{ future: { nested: true } },
	);
	const polluted = JSON.parse('{"safe":true,"__proto__":{"admin":true}}');
	const unknown = extractUnknownConfigFields(polluted, { safe: true });
	assert.equal(Object.getPrototypeOf(unknown), Object.prototype);
	assert.equal(unknown.admin, undefined);
});

test("media descriptors distinguish images, video, audio and common upstream field names", () => {
	assert.equal(configMediaDescriptor("site", "ogImage")?.kind, "image");
	assert.equal(configMediaDescriptor("music", "tracks[].source")?.kind, "audio");
	assert.equal(configMediaKind("profile", "avatar"), "image");
	assert.equal(configMediaKind("site", "futureHeroPoster"), "image");
	assert.equal(configMediaKind("site", "backgroundVideo"), "video");
	assert.equal(configMediaKind("music", "backgroundAudio"), "audio");
	assert.match(configMediaAccept("image"), /^image\//);
	assert.match(configMediaAccept("video"), /^video\//);
	assert.match(configMediaAccept("audio"), /^audio\//);
});

test("stale hash and prototype keys fail without changing the configuration file", async () => {
	const { service, contentRoot } = await fixture();
	const site = (await service.load()).domains.find(
		(domain) => domain.id === "site",
	);
	assert.ok(site);
	const file = join(contentRoot, "config", "site.yaml");
	const before = await readFile(file, "utf8");

	await assert.rejects(
		service.write({
			domain: "site",
			patch: { title: "Stale" },
			expectedHash: "0".repeat(64),
		}),
		(error) =>
			error instanceof StudioSiteConfigError && error.code === "hash-conflict",
	);

	const polluted = { title: "Polluted" };
	Object.defineProperty(polluted, "__proto__", {
		value: { admin: true },
		enumerable: true,
		configurable: true,
	});
	await assert.rejects(
		service.write({
			domain: "site",
			patch: polluted,
			expectedHash: site.hash,
		}),
		/不可接受的字段/,
	);
	assert.equal(await readFile(file, "utf8"), before);
});
