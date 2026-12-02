import { expect, test } from "@playwright/test";
import {
	type SiteConfigFileState,
	siteConfigDomainDefinitions,
} from "../../src/components/organisms/affine-studio/site-config-model";

const domains: SiteConfigFileState[] = siteConfigDomainDefinitions.map(
	(definition) => ({
		id: definition.id,
		path: definition.path,
		present: definition.id === "site" || definition.id === "profile",
		hash: "a".repeat(64),
		...(definition.id === "site"
			? {
					values: {
						title: "Inkbloom",
						futureSetting: { enabled: true, mode: "compact" },
					},
				}
			: {}),
	}),
);

const uploadedAsset = {
	id: "00000000-0000-4000-8000-000000000001",
	url: "/assets/uploads/image/config-upload.png",
	kind: "image",
	mime: "image/png",
	name: "config-upload.png",
	size: 68,
	extension: "png",
	modifiedAt: "2026-12-01T00:00:00.000Z",
	width: 1,
	height: 1,
};
const uploadedAudio = {
	...uploadedAsset,
	id: "00000000-0000-4000-8000-000000000002",
	url: "/assets/uploads/audio/config-upload.mp3",
	kind: "audio",
	mime: "audio/mpeg",
	name: "config-upload.mp3",
	extension: "mp3",
	width: undefined,
	height: undefined,
};

test.describe("Structured configuration platform", () => {
	test.beforeEach(async ({ page }) => {
		page.on("dialog", (dialog) => void dialog.accept());
		await page.route("**/__studio/config/", async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({ domains }),
			});
		});
		await page.route("**/__studio/media/assets?kind=*", async (route) => {
			const kind = new URL(route.request().url()).searchParams.get("kind");
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					assets: [kind === "audio" ? uploadedAudio : uploadedAsset],
				}),
			});
		});
		await page.route("**/__studio/media/assets/upload", async (route) => {
			const body = route.request().postDataJSON();
			const asset = body.kind === "audio" ? uploadedAudio : uploadedAsset;
			expect(body.fileName).toBe(
				body.kind === "audio" ? "config-upload.mp3" : "config-upload.png",
			);
			expect(body.dataUrl).toMatch(
				body.kind === "audio"
					? /^data:audio\/mpeg;base64,/
					: /^data:image\/png;base64,/,
			);
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({ asset }),
			});
		});
	});

	test("media fields expose upload and media-library insertion", async ({
		page,
	}) => {
		await page.goto("/studio/settings/", { waitUntil: "domcontentloaded" });
		await expect(page.locator('[data-settings-ready="true"]')).toBeVisible();
		await page.locator('[data-settings-section="site"]').click();
		const field = page.locator('[data-media-path="ogImage"]');
		await expect(field).toBeVisible();
		await field.locator('input[type="file"]').setInputFiles({
			name: "config-upload.png",
			mimeType: "image/png",
			buffer: Buffer.from(
				"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
				"base64",
			),
		});
		const urlInput = field.locator('input:not([type="file"])');
		await expect(urlInput).toHaveValue(uploadedAsset.url);
		await expect(field.locator("img")).toHaveAttribute(
			"src",
			uploadedAsset.url,
		);
		await expect(field.getByText("已上传 config-upload.png")).toBeVisible();

		await field.getByRole("button", { name: "媒体库" }).click();
		await expect(
			field.getByRole("option", { name: "选择 config-upload.png" }),
		).toBeVisible();
		await field.getByRole("option", { name: "选择 config-upload.png" }).click();
		await expect(urlInput).toHaveValue(uploadedAsset.url);
	});

	test("audio source fields use the audio capability and upload endpoint", async ({
		page,
	}) => {
		await page.goto("/studio/settings/", { waitUntil: "domcontentloaded" });
		await expect(page.locator('[data-settings-ready="true"]')).toBeVisible();
		await page.locator('[data-settings-section="music"]').click();
		await page
			.getByLabel(/^数据源$|^Data source$/)
			.first()
			.selectOption("custom");
		const add = page.getByRole("button", { name: /新增曲目|Add track/ });
		if (await add.isVisible().catch(() => false)) await add.click();
		const field = page.locator('[data-media-path="tracks[].source"]').first();
		await expect(field).toBeVisible();
		await expect(field.locator('input[type="file"]')).toHaveAttribute(
			"accept",
			/audio/,
		);
		await field.locator('input[type="file"]').setInputFiles({
			name: "config-upload.mp3",
			mimeType: "audio/mpeg",
			buffer: Buffer.from("ID3fixture-audio"),
		});
			await expect(field.locator('input[type="url"]')).toHaveValue(
				uploadedAudio.url,
			);
	});

	test("upstream fields are editable and written as a minimal patch", async ({
		page,
	}) => {
		let posted: Record<string, unknown> = {};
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
		const advanced = page.locator('[data-unknown-config="site"]');
		await expect(advanced).toBeVisible();
		await expect(
			advanced.getByRole("heading", { name: "上游新增字段" }),
		).toBeVisible();
		await expect(
			advanced.getByRole("switch", { name: "Future Setting Enabled" }),
		).toHaveAttribute("aria-checked", "true");
		await advanced.getByLabel("Future Setting Mode").fill("expanded");
		await expect(
			advanced.getByRole("switch", { name: "Future Setting Enabled" }),
		).toHaveAttribute("aria-checked", "true");
		await page
			.getByRole("button", { name: /保存配置|Save configuration/ })
			.click();
		await expect(page.getByText(/已保存并同步|Saved and synced/)).toBeVisible();
		expect(posted.patch).toMatchObject({
			futureSetting: { mode: "expanded" },
		});
		expect(
			(posted.patch as { futureSetting?: Record<string, unknown> })
				.futureSetting,
		).not.toHaveProperty("enabled");
		expect(posted.patch).not.toHaveProperty("title");
	});
});
