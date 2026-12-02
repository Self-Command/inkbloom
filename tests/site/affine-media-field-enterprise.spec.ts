import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { parse as parseYaml } from "yaml";
import {
	type SiteConfigFileState,
	siteConfigDomainDefinitions,
} from "../../src/components/organisms/affine-studio/site-config-model.ts";

const domains: SiteConfigFileState[] = siteConfigDomainDefinitions.map(
	(definition) => ({
		id: definition.id,
		path: definition.path,
		present: definition.id === "site",
		hash: "a".repeat(64),
		...(definition.id === "site"
			? {
					values: {
						title: "YAML title",
						ogImage: "/cover-from-yaml.jpg",
					},
					unknown: {},
				}
			: {}),
	}),
);

const imageAsset = {
	id: "asset-image",
	url: "/media/loaded-image.png",
	kind: "image",
	mime: "image/png",
	name: "loaded-image.png",
	size: 68,
	extension: "png",
	modifiedAt: "2026-12-01T00:00:00.000Z",
};

async function openSite(page: Page) {
	await page.route(/\/__studio\/config\/$/, async (route) => {
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({ domains }),
		});
	});
	await page.route("**/__studio/media/assets?kind=*", async (route) => {
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({ assets: [imageAsset] }),
		});
	});
	await page.goto("/studio/settings/", { waitUntil: "domcontentloaded" });
	await expect(page.locator('[data-settings-ready="true"]')).toBeVisible();
	await page.locator('[data-settings-section="site"]').click();
}

test.use({ trace: "off" });

test.describe("Enterprise media field acceptance", () => {
	test.beforeEach(async ({ page }) => {
		page.on("dialog", (dialog) => void dialog.accept());
	});

	test("media field reflects YAML, has a label, and keeps a deterministic tab order", async ({
		page,
	}) => {
		await openSite(page);
		const field = page.locator('[data-media-path="ogImage"]');
		const input = field.locator('input[type="url"]');
		await expect(input).toHaveValue("/cover-from-yaml.jpg");
		expect((await input.getAttribute("aria-label"))?.trim()).toBeTruthy();
		await expect(field.locator("img")).toHaveAttribute(
			"src",
			"/cover-from-yaml.jpg",
		);

		await input.focus();
		await page.keyboard.press("Tab");
		await expect
			.poll(() =>
				page.evaluate(() => document.activeElement?.getAttribute("aria-label")),
			)
			.toMatch(/上传/);
		await page.keyboard.press("Tab");
		await expect
			.poll(() => page.evaluate(() => document.activeElement?.textContent))
			.toContain("媒体库");
	});

	test("real content repository values populate the structured form", async ({
		page,
	}) => {
		const source = await readFile(
			resolve(process.cwd(), "content/config/site.yaml"),
			"utf8",
		);
		const site = parseYaml(source) as { title?: string };
		await page.goto("/studio/settings/", { waitUntil: "domcontentloaded" });
		await expect(page.locator('[data-settings-ready="true"]')).toBeVisible();
		await page.locator('[data-settings-section="site"]').click();
		await expect(
			page.getByRole("textbox", { name: /站点标题|Site title/ }),
		).toHaveValue(String(site.title ?? ""));
	});

	test("media library popover is named, moves focus, and closes on Escape", async ({
		page,
	}) => {
		await openSite(page);
		const field = page.locator('[data-media-path="ogImage"]');
		const libraryButton = field.getByRole("button", { name: "媒体库" });
		await libraryButton.click();
		const listbox = field.getByRole("listbox");
		await expect(listbox).toBeVisible();
		await expect.soft(listbox).toHaveAccessibleName(/.+/);
		await expect
			.soft(
				listbox.getByRole("option", { name: /选择 loaded-image\.png/ }),
			)
			.toBeFocused();
		await page.keyboard.press("Escape");
		await expect.soft(listbox).toBeHidden();
		await expect.soft(libraryButton).toBeFocused();
	});

	test("failed upload shows an alert once without clobbering the configured URL", async ({
		page,
	}) => {
		let requests = 0;
		await page.route("**/__studio/media/assets/upload", async (route) => {
			requests += 1;
			await route.fulfill({
				status: 500,
				contentType: "application/json",
				body: JSON.stringify({ error: "upload rejected" }),
			});
		});
		await openSite(page);
		const field = page.locator('[data-media-path="ogImage"]');
		await field.locator('input[type="file"]').setInputFiles({
			name: "broken.png",
			mimeType: "image/png",
			buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
		});
		await expect(field.getByRole("alert")).toContainText("upload rejected");
		await expect(field.locator('input[type="url"]')).toHaveValue(
			"/cover-from-yaml.jpg",
		);
		expect(requests).toBe(1);
	});

	test("successful upload performs one request and does not save implicitly", async ({
		page,
	}) => {
		let uploads = 0;
		let writes = 0;
		await page.route("**/__studio/media/assets/upload", async (route) => {
			uploads += 1;
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({ asset: imageAsset }),
			});
		});
		await page.route("**/__studio/config/write", async (route) => {
			writes += 1;
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					id: "site",
					path: "config/site.yaml",
					present: true,
					hash: "b".repeat(64),
					synced: true,
				}),
			});
		});
		await openSite(page);
		const field = page.locator('[data-media-path="ogImage"]');
		await field.locator('input[type="file"]').setInputFiles({
			name: "loaded-image.png",
			mimeType: "image/png",
			buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
		});
		await expect(field.locator('input[type="url"]')).toHaveValue(
			"/media/loaded-image.png",
		);
		expect(uploads).toBe(1);
		expect(writes).toBe(0);
	});

	test("wrong MIME type is rejected before any upload request", async ({
		page,
	}) => {
		let uploads = 0;
		await page.route("**/__studio/media/assets/upload", async (route) => {
			uploads += 1;
			await route.fulfill({ status: 500 });
		});
		await openSite(page);
		const field = page.locator('[data-media-path="ogImage"]');
		await field.locator('input[type="file"]').setInputFiles({
			name: "not-image.txt",
			mimeType: "text/plain",
			buffer: Buffer.from("not an image"),
		});
		await expect(field.getByRole("alert")).toContainText("不是图片");
		expect(uploads).toBe(0);
	});

	test("audio media keeps its typed preview after upload", async ({ page }) => {
		await page.route("**/__studio/media/assets/upload", async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					asset: {
						...imageAsset,
						id: "asset-audio",
						url: "/media/loaded-audio.mp3",
						kind: "audio",
						mime: "audio/mpeg",
						name: "loaded-audio.mp3",
						extension: "mp3",
					},
				}),
			});
		});
		await openSite(page);
		await page.locator('[data-settings-section="music"]').click();
		await page
			.getByLabel(/^数据源$|^Data source$/)
			.first()
			.selectOption("custom");
		await page.getByRole("button", { name: /新增曲目|Add track/ }).click();
		const source = page.locator('[data-media-path="tracks[].source"]').first();
		await source.locator('input[type="file"]').setInputFiles({
			name: "loaded-audio.mp3",
			mimeType: "audio/mpeg",
			buffer: Buffer.from("audio"),
		});
		await expect(source.locator('input[type="url"]')).toHaveValue(
			"/media/loaded-audio.mp3",
		);
		await expect(source.locator("audio")).toHaveAttribute(
			"src",
			"/media/loaded-audio.mp3",
		);
	});
});
