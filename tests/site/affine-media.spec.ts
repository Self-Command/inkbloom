import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import sharp from "sharp";

const testAlbumId = `StudioMediaTest${randomUUID().slice(0, 8)}`;
const uiAlbumId = `StudioUiAlbum${randomUUID().slice(0, 8)}`;
const testAlbumDirectory = join(
	process.cwd(),
	"public",
	"images",
	"albums",
	testAlbumId,
);
const uiAlbumDirectory = join(
	process.cwd(),
	"public",
	"images",
	"albums",
	uiAlbumId,
);

test.describe("writing media library", () => {
	test.beforeAll(async () => {
		await mkdir(testAlbumDirectory, { recursive: true });
		await writeFile(
			join(testAlbumDirectory, "info.json"),
			`${JSON.stringify(
				{
					title: "Studio media test",
					description: "Temporary Playwright album",
					cover: "cover.webp",
					date: "2026-11-30",
					tags: ["test"],
				},
				null,
				2,
			)}\n`,
		);
		const cover = await sharp({
			create: {
				width: 48,
				height: 32,
				channels: 3,
				background: "#4c6d94",
			},
		})
			.webp()
			.toBuffer();
		await writeFile(join(testAlbumDirectory, "cover.webp"), cover);
		await writeFile(join(testAlbumDirectory, "photo-1.webp"), cover);
	});

	test.afterAll(async () => {
		await rm(testAlbumDirectory, { recursive: true, force: true }).catch(
			() => undefined,
		);
		await rm(uiAlbumDirectory, { recursive: true, force: true }).catch(
			() => undefined,
		);
	});

	test("lists real local media, inserts Markdown and sets a cover", async ({
		page,
		request,
	}) => {
		const response = await request.get("/__studio/media/");
		expect(response.ok()).toBeTruthy();
		const payload = (await response.json()) as {
			assets?: Array<{ url?: string; name?: string; album?: string }>;
		};
		const assets = payload.assets ?? [];
		expect(assets.length).toBeGreaterThan(0);
		for (const asset of assets) {
			expect(asset.url).toMatch(/^\/(?:images|assets)\//);
			expect(asset.url).not.toContain("..");
			expect(asset.url).not.toContain("\\");
			expect(asset.name).toBeTruthy();
		}

		await page.goto("/studio/write/?doc=guide", {
			waitUntil: "domcontentloaded",
		});
		const editor = page.getByTestId("affine-markdown-editor");
		await expect(editor).toBeVisible();
		await page.getByTestId("as-open-media-library").click();
		const dialog = page.getByTestId("as-media-library");
		await expect(dialog).toBeVisible();
		await expect(page.locator(".as-media-card").first()).toBeVisible({
			timeout: 20_000,
		});
		expect(await page.locator(".as-media-card").count()).toBeGreaterThan(0);

		const search = page.locator(".as-media-toolbar input");
		await search.fill(assets[0]?.album ?? "");
		await expect(page.locator(".as-media-card").first()).toBeVisible();
		const first = page.locator(".as-media-card").first();
		const assetUrl = await first.getAttribute("data-media-url");
		expect(assetUrl).toMatch(/^\/(?:images|assets)\//);
		await first
			.locator(".as-media-card-actions button")
			.filter({ hasText: "插入" })
			.click();
		await expect(dialog).not.toBeVisible();
		await expect(editor).toContainText("![");
		await expect(editor).toContainText(assetUrl ?? "");

		await page.getByTestId("as-inspector-toggle").click();
		await page.getByTestId("as-panel-properties").click();
		await page.getByTestId("as-metadata-media").click();
		await expect(dialog).toBeVisible();
		const cover = page.locator(".as-media-card").first();
		const coverUrl = await cover.getAttribute("data-media-url");
		await cover
			.locator(".as-media-card-actions button")
			.filter({ hasText: "设为封面" })
			.click();
		await expect(page.getByTestId("as-metadata-image")).toHaveValue(
			coverUrl ?? "",
		);
	});

	test("390px media library stays inside the viewport without horizontal overflow", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto("/studio/write/?doc=guide", {
			waitUntil: "domcontentloaded",
		});
		await expect(page.getByTestId("affine-markdown-editor")).toBeVisible();
		await page.getByTestId("as-toolbar-more").click();
		await page
			.getByTestId("as-toolbar-more-menu")
			.getByRole("menuitem", { name: "媒体库" })
			.click();
		const dialog = page.getByTestId("as-media-library");
		await expect(dialog).toBeVisible();
		await expect(page.locator(".as-media-card").first()).toBeVisible({
			timeout: 20_000,
		});
		const box = await dialog.boundingBox();
		expect(box?.width).toBeLessThanOrEqual(390);
		expect(box?.height).toBeLessThanOrEqual(844);
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBeTruthy();
	});

	test("uploads to a fixed album, deletes recoverably and restores", async ({
		page,
	}) => {
		const uploadName = `studio-upload-${randomUUID().slice(0, 8)}.png`;
		const image = await sharp({
			create: {
				width: 64,
				height: 44,
				channels: 4,
				background: { r: 113, g: 63, b: 117, alpha: 1 },
			},
		})
			.png()
			.toBuffer();
		await page.goto("/studio/write/?doc=guide", {
			waitUntil: "domcontentloaded",
		});
		await expect(page.getByTestId("affine-markdown-editor")).toBeVisible();
		await page.getByTestId("as-open-media-library").click();
		const dialog = page.getByTestId("as-media-library");
		await expect(dialog).toBeVisible();
		await page.getByRole("button", { name: "上传图片" }).first().click();
		const uploadPanel = page.locator(".as-media-upload-panel");
		await expect(uploadPanel).toBeVisible();
		await uploadPanel.locator('input[type="file"]').setInputFiles({
			name: uploadName,
			mimeType: "image/png",
			buffer: image,
		});
		await uploadPanel.getByRole("combobox").selectOption(testAlbumId);
		await uploadPanel
			.locator(".as-media-upload-actions button")
			.filter({ hasText: "上传图片" })
			.click();
		await expect(page.getByText("1 张成功，0 张失败")).toBeVisible({
			timeout: 30_000,
		});

		const search = page.locator(".as-media-toolbar input");
		await search.fill(uploadName);
		const card = page.locator(".as-media-card").first();
		await expect(card).toBeVisible({ timeout: 20_000 });
		await expect(card).toContainText(uploadName.replace(/\.png$/, ""));

		page.once("dialog", (dialog) => dialog.accept());
		await card.getByRole("button", { name: "移到回收站" }).click();
		await expect(page.getByText("图片已移入回收站")).toBeVisible();
		await page.getByRole("button", { name: /最近删除/ }).click();
		const trash = page
			.locator("[data-trash-id]")
			.filter({ hasText: uploadName.replace(/\.png$/, "") });
		await expect(trash).toBeVisible({ timeout: 20_000 });
		await trash.getByRole("button", { name: "恢复图片" }).click();
		await expect(page.getByText("图片已恢复到原相册")).toBeVisible();
		await expect(page.locator(".as-media-trash-preview")).toHaveCount(0);
	});

	test("manages album metadata, cover, creation and recoverable deletion", async ({
		page,
	}) => {
		await page.goto("/studio/write/?doc=guide", {
			waitUntil: "domcontentloaded",
		});
		await expect(page.getByTestId("affine-markdown-editor")).toBeVisible();
		await page.getByTestId("as-open-media-library").click();
		await expect(page.getByTestId("as-media-library")).toBeVisible();
		await page.getByRole("button", { name: "相册管理" }).click();
		const albumButton = page.locator(`[data-album-id="${testAlbumId}"]`);
		await expect(albumButton).toBeVisible({ timeout: 20_000 });
		await albumButton.click();

		const title = page.getByLabel("相册标题", { exact: true });
		await title.fill("Studio media test edited");
		await page.getByRole("button", { name: "保存相册" }).click();
		await expect(page.getByText("相册元数据已更新")).toBeVisible();

		const coverEditor = page.locator(".as-media-album-cover-editor");
		await coverEditor.locator("select").selectOption({
			label: "photo-1.webp",
		});
		await coverEditor.getByRole("button", { name: "设为相册封面" }).click();
		await expect(page.getByText("相册封面已更新")).toBeVisible();

		await page.getByRole("button", { name: "新建相册" }).first().click();
		await page.getByLabel("相册 ID", { exact: true }).fill(uiAlbumId);
		await page.getByLabel("相册标题", { exact: true }).fill("UI Album");
		await page.getByRole("button", { name: "保存相册" }).click();
		await expect(page.getByText("相册已创建")).toBeVisible();
		await expect(page.locator(`[data-album-id="${uiAlbumId}"]`)).toBeVisible();

		page.once("dialog", (dialog) => dialog.accept());
		await page.getByRole("button", { name: "删除相册" }).click();
		await expect(page.getByText("相册已移入回收站")).toBeVisible();
		await page.getByRole("button", { name: /最近删除/ }).click();
		const albumTrash = page
			.locator("[data-album-trash-id]")
			.filter({ hasText: "UI Album" });
		await expect(albumTrash).toBeVisible();
		await albumTrash.getByRole("button", { name: "恢复相册" }).click();
		await expect(page.getByText("相册已恢复")).toBeVisible();
		await expect(page.locator("[data-album-trash-id]")).toHaveCount(0);
	});

	test("batch uploads images and persists photo metadata and order", async ({
		page,
	}) => {
		const suffix = randomUUID().slice(0, 8);
		const names = [`batch-a-${suffix}.png`, `batch-b-${suffix}.png`];
		const image = await sharp({
			create: {
				width: 52,
				height: 36,
				channels: 3,
				background: "#4e789c",
			},
		})
			.png()
			.toBuffer();
		await page.goto("/studio/write/?doc=guide", {
			waitUntil: "domcontentloaded",
		});
		await expect(page.getByTestId("affine-markdown-editor")).toBeVisible();
		await page.getByTestId("as-open-media-library").click();
		await expect(page.getByTestId("as-media-library")).toBeVisible();
		await page.getByRole("button", { name: "上传图片" }).first().click();
		const panel = page.locator(".as-media-upload-panel");
		await panel.locator('input[type="file"]').setInputFiles(
			names.map((name) => ({
				name,
				mimeType: "image/png",
				buffer: image,
			})),
		);
		await panel.getByRole("combobox").selectOption(testAlbumId);
		await expect(page.locator(".as-media-upload-file")).toHaveCount(2);
		await panel
			.locator(".as-media-upload-actions button")
			.filter({ hasText: "上传图片" })
			.click();
		await expect(page.getByText("2 张成功，0 张失败")).toBeVisible({
			timeout: 30_000,
		});

		await page.getByRole("button", { name: "相册管理" }).click();
		await page.locator(`[data-album-id="${testAlbumId}"]`).click();
		const rowA = page.locator(`[data-photo-name="${names[0]}"]`);
		const rowB = page.locator(`[data-photo-name="${names[1]}"]`);
		await expect(rowA).toBeVisible({ timeout: 20_000 });
		await expect(rowB).toBeVisible();
		await rowA.getByLabel("显示标题").fill("批量照片 A");
		await rowA.getByLabel("替代文本").fill("替代文本 A");
		await rowA.getByLabel("标签（逗号分隔）").fill("batch, fixture");
		await page
			.locator(".as-media-photo-row")
			.first()
			.getByRole("button", { name: "照片下移" })
			.click();
		await page.getByRole("button", { name: "保存照片信息" }).click();
		await expect(page.getByText("照片信息已保存")).toBeVisible({
			timeout: 30_000,
		});
		await expect(rowA.getByLabel("显示标题")).toHaveValue("批量照片 A");
		await expect(rowA.getByLabel("替代文本")).toHaveValue("替代文本 A");
	});
});
