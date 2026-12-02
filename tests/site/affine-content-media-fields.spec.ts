import { expect, test } from "@playwright/test";
import { studioDataModules } from "../../src/components/organisms/affine-studio/data-schemas.ts";

const uploadedAsset = {
	id: "00000000-0000-4000-8000-000000000010",
	url: "/images/uploads/content-media.png",
	kind: "image",
	mime: "image/png",
	name: "content-media.png",
	size: 68,
	extension: "png",
	modifiedAt: "2026-12-01T00:00:00.000Z",
	width: 1,
	height: 1,
};

async function mockUpload(page: import("@playwright/test").Page) {
	const bodies: Record<string, unknown>[] = [];
	await page.route("**/__studio/media/assets/upload", async (route) => {
		bodies.push(route.request().postDataJSON() as Record<string, unknown>);
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({ asset: uploadedAsset }),
		});
	});
	return bodies;
}

test.use({ trace: "off" });

test.describe("Content media URL fields", () => {
	test("data workspace renders media adapters only for media semantics", async ({
		page,
	}) => {
		const friends = studioDataModules.find((module) => module.id === "friends");
		if (!friends) throw new Error("friends schema missing");
		await page.route(/\/__studio\/data\/$/, async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					modules: [
						{
							id: friends.id,
							sourcePath: friends.sourcePath,
							hash: "d".repeat(64),
							fields: friends.fields,
							items: [
								{
									id: 1,
									title: "Media friend",
									imgurl: "/friends/media-friend.png",
									desc: "Media field test",
									siteurl: "https://example.com",
									tags: [],
								},
							],
						},
					],
				}),
			});
		});
		const uploads = await mockUpload(page);
		await page.goto("/studio/data/", { waitUntil: "domcontentloaded" });
		await expect(page.getByTestId("studio-data")).toBeVisible();

		const imageField = page.locator('[data-field="imgurl"]');
		await expect(page.getByTestId("as-data-imgurl")).toHaveValue(
			"/friends/media-friend.png",
		);
		await expect(page.getByTestId("as-data-imgurl-upload")).toHaveAttribute(
			"accept",
			/image\//,
		);
		await expect(page.getByTestId("as-data-imgurl-library")).toBeVisible();
		await expect(
			page.locator('[data-field="siteurl"] input[type="file"]'),
		).toHaveCount(0);

		await page.getByTestId("as-data-imgurl-upload").setInputFiles({
			name: "content-media.png",
			mimeType: "image/png",
			buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		});
		await expect(page.getByTestId("as-data-imgurl")).toHaveValue(
			uploadedAsset.url,
		);
		await expect(imageField.locator("img")).toHaveAttribute(
			"src",
			uploadedAsset.url,
		);
		expect(uploads[0]).toMatchObject({
			kind: "image",
			fileName: "content-media.png",
		});
	});

	test("post cover uses the same URL, upload and full media library flow", async ({
		page,
	}) => {
		const uploads = await mockUpload(page);
		await page.goto("/studio/write/?doc=guide", {
			waitUntil: "domcontentloaded",
		});
		await expect(page.getByTestId("affine-markdown-editor")).toBeVisible();
		await page.getByTestId("as-inspector-toggle").click();
		await expect(page.getByTestId("as-metadata-image")).toBeVisible();
		await expect(page.getByTestId("as-metadata-media")).toBeVisible();
		await page.getByTestId("as-metadata-image-upload").setInputFiles({
			name: "content-media.png",
			mimeType: "image/png",
			buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		});
		await expect(page.getByTestId("as-metadata-image")).toHaveValue(
			uploadedAsset.url,
		);
		await expect(
			page.getByTestId("as-metadata-image-field").locator("img"),
		).toHaveAttribute("src", uploadedAsset.url);
		expect(uploads[0]).toMatchObject({
			kind: "image",
			fileName: "content-media.png",
		});
	});

	test("moment image entries upload and preview without losing URL editing", async ({
		page,
	}) => {
		const uploads = await mockUpload(page);
		await page.goto("/studio/?kind=moment", { waitUntil: "domcontentloaded" });
		await expect(
			page.locator('.as-content-kind[data-kind="moment"]'),
		).toHaveAttribute("aria-pressed", "true");
		await expect(page.locator(".as-document-item").first()).toHaveAttribute(
			"data-kind",
			"moment",
		);
		const moment = await page
			.locator(".as-doc-title")
			.first()
			.getAttribute("href");
		if (!moment) throw new Error("moment fixture missing");
		await page.goto(moment, { waitUntil: "domcontentloaded" });
		await expect(page.getByTestId("affine-markdown-editor")).toBeVisible();
		await page.waitForTimeout(700);
		await page.getByTestId("as-inspector-toggle").click();
		await expect(page.getByTestId("as-moment-images")).toBeVisible();
		await page.getByTestId("as-moment-image-add").click();

		const upload = page
			.locator('[data-testid^="as-moment-image-src-"][data-testid$="-upload"]')
			.first();
		const uploadId = await upload.getAttribute("data-testid");
		const index = uploadId?.match(/src-(\d+)-upload/)?.[1];
		if (!index) throw new Error("moment media test id missing");
		await upload.setInputFiles({
			name: "content-media.png",
			mimeType: "image/png",
			buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		});
		await expect(page.getByTestId(`as-moment-image-src-${index}`)).toHaveValue(
			uploadedAsset.url,
		);
		await expect(
			page.getByTestId(`as-moment-image-src-field-${index}`).locator("img"),
		).toHaveAttribute("src", uploadedAsset.url);
		expect(uploads[0]).toMatchObject({
			kind: "image",
			fileName: "content-media.png",
		});
	});
});
