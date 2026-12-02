import { expect, type Page, test } from "@playwright/test";
import { studioDataModules } from "../../src/components/organisms/affine-studio/data-schemas.ts";
import {
	type SiteConfigFileState,
	siteConfigDomainDefinitions,
} from "../../src/components/organisms/affine-studio/site-config-model.ts";

const domainValues: Partial<Record<string, Record<string, unknown>>> = {
	site: {
		title: "Loaded from YAML",
		ogImage: "/cover-from-yaml.jpg",
		futureFeature: { enabledByUpstream: true },
	},
	profile: {
		name: "Loaded writer",
		avatar: "/avatar-from-yaml.jpg",
	},
};

const domains: SiteConfigFileState[] = siteConfigDomainDefinitions.map(
	(definition) => ({
		id: definition.id,
		path: definition.path,
		present: Boolean(domainValues[definition.id]),
		hash: "a".repeat(64),
		values: domainValues[definition.id],
		...(definition.id === "site"
			? {
					unknown: {
						futureFeature: { enabledByUpstream: true },
					},
				}
			: {}),
	}),
);

async function openSettings(page: Page) {
	await page.goto("/studio/settings/", { waitUntil: "domcontentloaded" });
	await expect(page.locator('[data-settings-ready="true"]')).toBeVisible();
}

test.use({ trace: "off" });

test.describe("Configuration media and upstream fields", () => {
	test.beforeEach(async ({ page }) => {
		page.on("dialog", (dialog) => void dialog.accept());
		await page.route(/\/__studio\/config\/$/, async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({ domains }),
			});
		});
	});

	test("exposes URL plus quick upload for every supported media field", async ({
		page,
	}) => {
		await openSettings(page);

		await page.locator('[data-settings-section="site"]').click();
		await expect(page.locator('[data-media-path="ogImage"]')).toBeVisible();
		await expect(
			page.locator('[data-media-path="banner.src.desktop"]'),
		).toBeVisible();
		await expect(
			page.locator('[data-media-path="banner.src.mobile"]'),
		).toBeVisible();
		await expect(
			page
				.locator('[data-unknown-config="site"]')
				.getByText("Og Image", { exact: true }),
		).toHaveCount(0);

		await page.locator('[data-settings-section="profile"]').click();
		await expect(page.locator('[data-media-path="avatar"]')).toBeVisible();
	});

	test("upload fills the media URL and only persists the changed known field", async ({
		page,
	}) => {
		let uploadBody: Record<string, unknown> = {};
		let writeBody: Record<string, unknown> = {};
		await page.route("**/__studio/media/assets/upload", async (route) => {
			uploadBody = route.request().postDataJSON();
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					asset: {
						id: "asset-poster",
						url: "/media/uploaded-poster.png",
						kind: "image",
						mime: "image/png",
						name: "poster.png",
						size: 12,
						extension: "png",
						modifiedAt: new Date().toISOString(),
					},
				}),
			});
		});
		await page.route(/\/__studio\/config\/write$/, async (route) => {
			writeBody = route.request().postDataJSON();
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

		await openSettings(page);
		await page.locator('[data-settings-section="site"]').click();
		const field = page.locator('[data-media-path="ogImage"]');
		await field.locator('input[type="file"]').setInputFiles({
			name: "poster.png",
			mimeType: "image/png",
			buffer: Buffer.from([
				0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
			]),
		});
		await expect(
			field.locator('input:not([type="file"])'),
		).toHaveValue("/media/uploaded-poster.png");
		expect(uploadBody).toMatchObject({
			kind: "image",
			fileName: "poster.png",
		});
		expect(String(uploadBody.dataUrl)).toMatch(/^data:image\/png;base64,/);

		await page
			.getByRole("button", { name: /保存配置|Save configuration/ })
			.click();
		await expect(
			page.getByText(/已保存并同步|Saved and synced/),
		).toBeVisible();
		expect(writeBody.domain).toBe("site");
		expect(writeBody.patch).toMatchObject({
			ogImage: "/media/uploaded-poster.png",
		});
		expect(writeBody.patch).not.toHaveProperty("futureFeature");
	});

	test("music track media supports audio upload and image cover upload", async ({
		page,
	}) => {
		await openSettings(page);
		await page.locator('[data-settings-section="music"]').click();
		await page
			.getByLabel(/^数据源$|^Data source$/)
			.first()
			.selectOption("custom");
		await page
			.getByRole("button", { name: /新增曲目|Add track/ })
			.click();

		const source = page.locator('[data-media-path="tracks[].source"]').first();
		const cover = page.locator('[data-media-path="tracks[].cover"]').first();
		await expect(source).toBeVisible();
		await expect(cover).toBeVisible();
		await expect(source.locator('input[type="file"]')).toHaveAttribute(
			"accept",
			/audio\//,
		);
		await expect(cover.locator('input[type="file"]')).toHaveAttribute(
			"accept",
			/image\//,
		);
	});

	test("data workspace media URL fields expose quick upload instead of manual-only input", async ({
		page,
	}) => {
		await page.route(/\/__studio\/data\/$/, async (route) => {
			const friends = studioDataModules.find((module) => module.id === "friends");
			if (!friends) throw new Error("friends schema missing");
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					modules: [
						{
							id: friends.id,
							sourcePath: friends.sourcePath,
							hash: "c".repeat(64),
							fields: friends.fields,
							items: [
								{
									id: 1,
									title: "Friend",
									imgurl: "/friends/friend.png",
									desc: "A friend",
									siteurl: "https://example.com",
									tags: [],
								},
							],
						},
					],
				}),
			});
		});

		await page.goto("/studio/data/", { waitUntil: "domcontentloaded" });
		await expect(page.getByTestId("studio-data")).toBeVisible();
		const mediaField = page.locator('[data-field="imgurl"]');
		await expect(
			mediaField.locator('input:not([type="file"])'),
		).toBeVisible();
		await expect(
			mediaField.getByRole("button", {
				name: /上传|Upload|媒体库|Library/,
			}),
		).toHaveCount(2);
	});

	test("media controls stay inside a 390px Inkbloom settings viewport", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await openSettings(page);
		await page.locator('[data-settings-section="site"]').click();
		await expect(page.locator('[data-media-path="ogImage"]')).toBeVisible();
		await expect
			.poll(() =>
				page.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
			)
			.toBe(true);
	});
});
