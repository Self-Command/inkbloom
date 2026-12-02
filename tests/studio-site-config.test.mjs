import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
	configMediaAccept,
	configMediaDescriptor,
	configMediaKind,
} from "../src/components/organisms/affine-studio/config-media-schema.ts";
import { siteConfigDomainIds } from "../src/components/organisms/affine-studio/site-config-model.ts";
import {
	createStudioSiteConfig,
	StudioSiteConfigError,
} from "../src/integration/studio-site-config.ts";

async function fixture() {
	const root = await mkdtemp(join(tmpdir(), "inkbloom-studio-site-config-"));
	const contentRoot = join(root, "content");
	await mkdir(join(contentRoot, "config"), { recursive: true });
	await mkdir(join(root, ".vscode", "schemas"), { recursive: true });
	await writeFile(
		join(root, ".vscode", "schemas", "site.schema.json"),
		JSON.stringify({
			type: "object",
			properties: {
				site: { type: "string" },
				title: { type: "string" },
				subtitle: { type: "string" },
				themeColor: {
					type: "object",
					properties: {
						hue: { type: "number" },
						fixed: { type: "boolean" },
					},
				},
			},
		}),
		"utf8",
	);
	await writeFile(
		join(contentRoot, "config", "site.yaml"),
		[
			"# Keep this header",
			'site: "https://example.com"',
			'title: "Original"',
			'subtitle: "Preserve me"',
			"futureSetting:",
			"  nested: kept",
			"themeColor:",
			"  hue: 262",
			"  fixed: false",
			"",
		].join("\n"),
		"utf8",
	);
	await writeFile(
		join(contentRoot, "config", "profile.yaml"),
		'name: "Writer"\nbio: "Hello"\nlinks: []\n',
		"utf8",
	);
	let syncCount = 0;
	const service = createStudioSiteConfig(root, {
		contentRoot,
		sync: async () => {
			syncCount += 1;
		},
	});
	return {
		root,
		contentRoot,
		service,
		syncCount: () => syncCount,
	};
}

test("loads every fixed config domain with source hash state", async () => {
	const { service } = await fixture();
	const snapshot = await service.load();
	assert.deepEqual(
		snapshot.domains.map((domain) => domain.id),
		siteConfigDomainIds,
	);
	for (const domain of snapshot.domains) {
		assert.match(domain.hash, /^[a-f0-9]{64}$/);
		assert.match(domain.path, /^config\/.+\.yaml$/);
	}
	assert.equal(
		snapshot.domains.find((domain) => domain.id === "site")?.present,
		true,
	);
	assert.deepEqual(
		snapshot.domains.find((domain) => domain.id === "site")?.values
			?.futureSetting,
		{ nested: "kept" },
	);
	assert.deepEqual(
		snapshot.domains.find((domain) => domain.id === "site")?.unknown,
		{ futureSetting: { nested: "kept" } },
	);
	assert.equal(
		snapshot.domains.find((domain) => domain.id === "music")?.present,
		false,
	);
});

test("media schema resolves explicit, inferred and video capabilities", () => {
	assert.equal(configMediaDescriptor("site", "ogImage")?.kind, "image");
	assert.equal(configMediaDescriptor("site", "banner.src.desktop")?.multiple, true);
	assert.equal(configMediaKind("site", "heroImage"), "image");
	assert.equal(configMediaKind("site", "futurePromoVideo"), "video");
	assert.equal(configMediaKind("music", "tracks[].source"), "audio");
	assert.match(configMediaAccept("image"), /image\/png/);
	assert.match(configMediaAccept("video"), /video\/mp4/);
	assert.match(configMediaAccept("audio"), /audio\/mpeg/);
});

test("writes a minimal patch, preserves comments and untouched YAML values, then syncs", async () => {
	const { service, contentRoot, syncCount } = await fixture();
	const site = (await service.load()).domains.find(
		(domain) => domain.id === "site",
	);
	assert.ok(site);
	const result = await service.write({
		domain: "site",
		patch: {
			title: "Inkbloom Studio",
			themeColor: { hue: 210 },
		},
		expectedHash: site.hash,
	});
	const source = await readFile(
		join(contentRoot, "config", "site.yaml"),
		"utf8",
	);
	assert.match(source, /# Keep this header/);
	assert.match(source, /title: "?Inkbloom Studio"?/);
	assert.match(source, /subtitle: "?Preserve me"?/);
	assert.match(source, /futureSetting:/);
	assert.match(source, /nested: kept/);
	assert.match(source, /hue: 210/);
	assert.match(source, /fixed: false/);
	assert.equal(result.present, true);
	assert.equal(result.synced, true);
	assert.notEqual(result.hash, site.hash);
	assert.equal(syncCount(), 1);
});

test("creates an absent domain file atomically from a validated patch", async () => {
	const { service, contentRoot, syncCount } = await fixture();
	const music = (await service.load()).domains.find(
		(domain) => domain.id === "music",
	);
	assert.ok(music);
	assert.equal(music.present, false);
	const result = await service.write({
		domain: "music",
		patch: {
			enable: true,
			provider: "meting",
			meting: { server: "netease", type: "playlist", id: "123" },
			defaultVolume: 0.55,
			defaultMode: "shuffle",
		},
		expectedHash: music.hash,
	});
	const source = await readFile(
		join(contentRoot, "config", "music.yaml"),
		"utf8",
	);
	assert.match(source, /音乐/);
	assert.match(source, /provider: meting/);
	assert.match(source, /defaultVolume: 0.55/);
	assert.equal(result.present, true);
	assert.equal(syncCount(), 1);
});

test("writes anime page metadata as a first-class page domain", async () => {
	const { service, contentRoot, syncCount } = await fixture();
	const anime = (await service.load()).domains.find(
		(domain) => domain.id === "anime",
	);
	assert.ok(anime);
	const result = await service.write({
		domain: "anime",
		patch: {
			enable: true,
			title: "追番记录",
			description: "正在看与看过的番剧。",
		},
		expectedHash: anime.hash,
	});
	assert.equal(result.present, true);
	const source = await readFile(
		join(contentRoot, "config", "anime.yaml"),
		"utf8",
	);
	assert.match(source, /enable: true/);
	assert.match(source, /追番记录/);
	assert.equal(syncCount(), 1);
});

test("writes article, list, license, permalink and footer domains", async () => {
	const { service, contentRoot, syncCount } = await fixture();
	const initial = await service.load();
	const state = (id) => {
		const entry = initial.domains.find((domain) => domain.id === id);
		assert.ok(entry, `missing ${id}`);
		return entry;
	};

	const permalink = state("permalink");
	await assert.rejects(
		service.write({
			domain: "permalink",
			patch: { enable: true, format: "../%postname%" },
			expectedHash: permalink.hash,
		}),
		(error) =>
			error instanceof StudioSiteConfigError && error.code === "invalid-config",
	);

	await service.write({
		domain: "article",
		patch: {
			lastUpdated: { enable: true, minimumAgeDays: 30 },
			discovery: {
				enable: true,
				related: { enable: true, count: 4 },
				random: { enable: false, count: 1 },
			},
			share: { enable: true, includeCover: false },
		},
		expectedHash: state("article").hash,
	});
	await service.write({
		domain: "postList",
		patch: {
			pageSize: 12,
			layout: { mode: "grid", cover: "left", cardWidth: "compact" },
		},
		expectedHash: state("postList").hash,
	});
	await service.write({
		domain: "license",
		patch: {
			enable: true,
			name: "CC BY 4.0",
			url: "https://creativecommons.org/licenses/by/4.0/",
		},
		expectedHash: state("license").hash,
	});
	await service.write({
		domain: "permalink",
		patch: { enable: true, format: "%year%/%monthnum%/%postname%" },
		expectedHash: permalink.hash,
	});
	await service.write({
		domain: "footer",
		patch: { enable: true },
		expectedHash: state("footer").hash,
	});

	const article = await readFile(
		join(contentRoot, "config", "article.yaml"),
		"utf8",
	);
	const postList = await readFile(
		join(contentRoot, "config", "post-list.yaml"),
		"utf8",
	);
	const license = await readFile(
		join(contentRoot, "config", "license.yaml"),
		"utf8",
	);
	const permalinkSource = await readFile(
		join(contentRoot, "config", "permalink.yaml"),
		"utf8",
	);
	const footer = await readFile(
		join(contentRoot, "config", "footer.yaml"),
		"utf8",
	);
	assert.match(article, /minimumAgeDays: 30/);
	assert.match(article, /count: 4/);
	assert.match(postList, /pageSize: 12/);
	assert.match(postList, /mode: grid/);
	assert.match(license, /CC BY 4.0/);
	assert.match(permalinkSource, /%year%\/%monthnum%\/%postname%/);
	assert.match(footer, /enable: true/);
	assert.equal(syncCount(), 5);
});

test("writes page modules, interaction, font, LLM and analytics domains", async () => {
	const { service, contentRoot, syncCount } = await fixture();
	const initial = await service.load();
	const state = (id) => {
		const entry = initial.domains.find((domain) => domain.id === id);
		assert.ok(entry, `missing ${id}`);
		return entry;
	};
	await service.write({
		domain: "about",
		patch: { enable: true, title: "关于我", description: "About page" },
		expectedHash: state("about").hash,
	});
	await service.write({
		domain: "projects",
		patch: {
			enable: true,
			title: "项目",
			categories: [
				{ key: "oss", label: "开源", icon: "material-symbols:code" },
			],
			disabledKeys: ["archived-project"],
		},
		expectedHash: state("projects").hash,
	});
	await service.write({
		domain: "fab",
		patch: {
			enable: true,
			align: "start",
			size: "small",
			items: [
				{
					type: "top",
					enable: true,
					devices: ["mobile"],
					scrollThresholdRatio: 0.8,
				},
			],
		},
		expectedHash: state("fab").hash,
	});
	await service.write({
		domain: "font",
		patch: { mode: "system", fontFamilies: [] },
		expectedHash: state("font").hash,
	});
	await service.write({
		domain: "llms",
		patch: {
			enable: true,
			generateFull: false,
			siteSummary: "AI-friendly site index",
			excludeTags: ["secret"],
			corePages: [{ title: "About", url: "/about/" }],
		},
		expectedHash: state("llms").hash,
	});
	await service.write({
		domain: "umami",
		patch: {
			enable: true,
			shareUrl: "https://umami.example.com/share/demo",
			websiteId: "site-id",
		},
		expectedHash: state("umami").hash,
	});
	assert.match(
		await readFile(join(contentRoot, "config", "about.yaml"), "utf8"),
		/title: 关于我/,
	);
	assert.match(
		await readFile(join(contentRoot, "config", "projects.yaml"), "utf8"),
		/disabledKeys:\s*\[ archived-project \]/,
	);
	assert.match(
		await readFile(join(contentRoot, "config", "fab.yaml"), "utf8"),
		/align: start/,
	);
	assert.match(
		await readFile(join(contentRoot, "config", "font.yaml"), "utf8"),
		/mode: system/,
	);
	assert.match(
		await readFile(join(contentRoot, "config", "llms.yaml"), "utf8"),
		/generateFull: false/,
	);
	assert.match(
		await readFile(join(contentRoot, "config", "umami.yaml"), "utf8"),
		/websiteId: site-id/,
	);
	assert.equal(syncCount(), 6);
});

test("rejects stale hashes and unknown domains while preserving upstream fields", async () => {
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
	await assert.rejects(
		service.write({
			domain: "../../.env",
			patch: { title: "Escape" },
			expectedHash: site.hash,
		}),
		(error) =>
			error instanceof StudioSiteConfigError && error.code === "invalid-domain",
	);
	const result = await service.write({
		domain: "site",
		patch: {
			futureSetting: { nested: "kept", addedByStudio: true },
			themeColor: { futureAccent: "violet" },
		},
		expectedHash: site.hash,
	});
	assert.equal(result.synced, true);
	const source = await readFile(file, "utf8");
	assert.match(source, /addedByStudio: true/);
	assert.match(source, /futureAccent: violet/);
	assert.match(source, /nested: kept/);
	assert.notEqual(source, before);
});

test("rejects prototype keys and rolls the file back when content sync fails", async () => {
	const root = await mkdtemp(
		join(tmpdir(), "inkbloom-studio-site-config-fail-"),
	);
	const contentRoot = join(root, "content");
	await mkdir(join(contentRoot, "config"), { recursive: true });
	const file = join(contentRoot, "config", "site.yaml");
	const original = 'site: "https://example.com"\ntitle: "Before"\n';
	await writeFile(file, original, "utf8");
	const service = createStudioSiteConfig(root, {
		contentRoot,
		sync: async () => {
			throw new Error("fixture sync failure");
		},
	});
	const site = (await service.load()).domains.find(
		(domain) => domain.id === "site",
	);
	assert.ok(site);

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

	await assert.rejects(
		service.write({
			domain: "site",
			patch: { title: "After" },
			expectedHash: site.hash,
		}),
		(error) =>
			error instanceof StudioSiteConfigError && error.code === "sync-failed",
	);
	assert.equal(await readFile(file, "utf8"), original);
});
