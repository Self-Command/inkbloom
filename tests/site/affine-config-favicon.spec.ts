import { expect, test } from "@playwright/test";
import {
	type SiteConfigFileState,
	siteConfigDomainDefinitions,
} from "../../src/components/organisms/affine-studio/site-config-model";

const uploadedAsset = {
	id: "favicon-upload",
	url: "/media/favicon-uploaded.png",
	kind: "image",
	mime: "image/png",
	name: "favicon-uploaded.png",
	size: 68,
	extension: "png",
	modifiedAt: "2026-12-01T00:00:00.000Z",
	width: 32,
	height: 32,
};

const domains: SiteConfigFileState[] = siteConfigDomainDefinitions.map(
	(definition) => ({
		id: definition.id,
		path: definition.path,
		present: definition.id === "site",
		hash: "a".repeat(64),
		...(definition.id === "site"
			? {
					values: {
						title: "Favicon fixture",
						favicon: [
							{
								src: "/logo/old.png",
								theme: "light",
								sizes: "32x32",
							},
						],
					},
					unknown: {},
				}
			: {}),
	}),
);

test("favicon array supports media upload, add, theme, sizes and minimal save", async ({
	page,
}) => {
	await page.route("**/__studio/config/", async (route) => {
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({ domains }),
		});
	});
	await page.route("**/__studio/media/assets?kind=image", async (route) => {
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({ assets: [uploadedAsset] }),
		});
	});
	await page.route("**/__studio/media/assets/upload", async (route) => {
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({ asset: uploadedAsset }),
		});
	});
	let posted: { patch?: Record<string, unknown> } = {};
	await page.route("**/__studio/config/write", async (route) => {
		posted = route.request().postDataJSON();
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

	await page.goto("/studio/settings/", { waitUntil: "domcontentloaded" });
	await expect(page.locator('[data-settings-ready="true"]')).toBeVisible();
	await page.locator('[data-settings-section="site"]').click();
	const editor = page.getByTestId("as-favicon-editor");
	await expect(editor).toBeVisible();

	const first = page.locator('[data-media-path="favicon[0].src"]');
	await expect(first.locator('input[type="url"]')).toHaveValue("/logo/old.png");
	await first.locator('input[type="file"]').setInputFiles({
		name: "favicon-uploaded.png",
		mimeType: "image/png",
		buffer: Buffer.from(
			"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
			"base64",
		),
	});
	await expect(first.locator('input[type="url"]')).toHaveValue(
		uploadedAsset.url,
	);

	await page.getByRole("button", { name: /新增图标|Add favicon/ }).click();
	const second = page.locator('[data-media-path="favicon[1].src"]');
	await expect(second).toBeVisible();
	await second.locator('input[type="url"]').fill("/logo/manual.png");
	await page
		.getByLabel("适用主题", { exact: true })
		.nth(1)
		.selectOption("dark");
	await page.getByLabel("图标尺寸", { exact: true }).nth(1).fill("16x16");

	await page.getByRole("button", { name: "保存配置" }).click();
	await expect(page.getByText("已保存并同步", { exact: true })).toBeVisible();
	expect(posted.patch?.favicon).toEqual([
		{
			src: uploadedAsset.url,
			theme: "light",
			sizes: "32x32",
		},
		{
			src: "/logo/manual.png",
			theme: "dark",
			sizes: "16x16",
		},
	]);
});
