import { expect, type Page, test } from "@playwright/test";

const EDITOR = "affine-markdown-editor";

async function newDraft(page: Page) {
	await page.goto("/studio/write/?new=1", { waitUntil: "domcontentloaded" });
	await expect(page.getByTestId(EDITOR)).toHaveCount(1);
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText("# 媒体插入验收\n\n正文");
	return editor;
}

async function openInsert(page: Page, kind: "image" | "video" | "audio") {
	await page.getByTestId("as-toolbar-insert").click();
	await page.getByTestId(`as-insert-${kind}`).click();
	const dialog = page.getByTestId("as-media-insert");
	await expect(dialog).toBeVisible();
	return dialog;
}

function lineText(page: Page): Promise<string> {
	return page
		.locator(".cm-line")
		.allTextContents()
		.then((lines) => lines.join("\n"));
}

test("media toolbar uses one icon family and inserts native Inkbloom Markdown", async ({
	page,
}) => {
	await newDraft(page);
	await page.getByTestId("as-toolbar-insert").click();
	const icons = await Promise.all(
		["image", "video", "audio"].map(async (kind) => {
			const icon = page.getByTestId(`as-insert-${kind}`).locator("svg").first();
			return icon.evaluate((element) => ({
				viewBox: element.getAttribute("viewBox"),
				width: element.getAttribute("width"),
				height: element.getAttribute("height"),
				mode: element.getAttribute("mode"),
			}));
		}),
	);
	expect(new Set(icons.map((icon) => icon.viewBox)).size).toBe(1);
	expect(new Set(icons.map((icon) => icon.width)).size).toBe(1);
	expect(new Set(icons.map((icon) => icon.height)).size).toBe(1);

	await page.getByTestId("as-insert-image").click();
	const image = page.getByTestId("as-media-insert");
	await expect(image).toBeVisible();
	await expect(image).toContainText("上传或选择媒体");
	await page
		.getByTestId("as-media-source")
		.fill("/images/albums/AcgExample/07.webp");
	await page.getByTestId("as-media-alt").fill("画廊图片");
	await page.getByTestId("as-media-title").fill("图片说明");
	await image.locator("select").last().selectOption("50");
	await page.getByTestId("as-media-insert-confirm").click();
	await expect(image).toHaveCount(0);
	expect(await lineText(page)).toContain(
		'![画廊图片 w-50%](/images/albums/AcgExample/07.webp "图片说明")',
	);

	await openInsert(page, "video");
	await page
		.getByTestId("as-media-source")
		.fill("/assets/uploads/video/demo.mp4");
	await page.getByTestId("as-media-title").fill("本地视频");
	await page.getByLabel("预加载").selectOption("auto");
	await page.getByTestId("as-media-insert-confirm").click();
	await expect(page.getByTestId("as-media-insert")).toHaveCount(0);
	expect(await lineText(page)).toContain(
		'::artplayer{src="/assets/uploads/video/demo.mp4" title="本地视频" preload="auto"}',
	);

	await openInsert(page, "audio");
	await page
		.getByTestId("as-media-source")
		.fill("/assets/uploads/audio/demo.mp3");
	await page.getByTestId("as-media-title").fill("本地音频");
	await page.getByTestId("as-media-insert-confirm").click();
	await expect(page.getByTestId("as-media-insert")).toHaveCount(0);
	expect(await lineText(page)).toContain(
		':audio-reader[本地音频]{src="/assets/uploads/audio/demo.mp3"}',
	);
});

test("media upload fills the source without inserting placeholder text", async ({
	page,
}) => {
	await newDraft(page);
	let payload: Record<string, unknown> | null = null;
	await page.route("**/__studio/media/assets/upload", async (route) => {
		payload = route.request().postDataJSON() as Record<string, unknown>;
		await route.fulfill({
			contentType: "application/json",
			body: JSON.stringify({
				asset: {
					id: "upload-1",
					url: "/assets/uploads/image/upload-1.png",
					kind: "image",
					mime: "image/png",
					name: "upload.png",
					size: 4,
				},
			}),
		});
	});
	const dialog = await openInsert(page, "image");
	await dialog.locator('input[type="file"]').setInputFiles({
		name: "upload.png",
		mimeType: "image/png",
		buffer: Buffer.from([137, 80, 78, 71]),
	});
	await expect(page.getByTestId("as-media-source")).toHaveValue(
		"/assets/uploads/image/upload-1.png",
	);
	expect(payload?.kind).toBe("image");
	expect(String(payload?.dataUrl)).toMatch(/^data:image\/png;base64,/);
	await page.getByTestId("as-media-insert-confirm").click();
	const source = await lineText(page);
	expect(source).toContain("](/assets/uploads/image/upload-1.png)");
	expect(source).not.toContain("链接文字");
	expect(source).not.toContain("example.com");
});

test("media card closes with Escape and stays inside a 390px viewport", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await newDraft(page);
	const dialog = await openInsert(page, "video");
	const box = await dialog.boundingBox();
	expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
	expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(391);
	expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
	expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(845);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBeTruthy();
	await page.keyboard.press("Escape");
	await expect(dialog).toHaveCount(0);
});

test("dropped images open the parameter card instead of bypassing it", async ({
	page,
}) => {
	await newDraft(page);
	await page.route("**/__studio/media/assets/upload", async (route) => {
		await route.fulfill({
			contentType: "application/json",
			body: JSON.stringify({
				asset: {
					id: "drop-1",
					url: "/assets/uploads/image/drop-1.png",
					kind: "image",
					mime: "image/png",
					name: "drop.png",
					size: 4,
				},
			}),
		});
	});
	await page.locator(".cm-content").evaluate((element) => {
		const transfer = new DataTransfer();
		transfer.items.add(
			new File([new Uint8Array([137, 80, 78, 71])], "drop.png", {
				type: "image/png",
			}),
		);
		element.dispatchEvent(
			new DragEvent("drop", {
				bubbles: true,
				cancelable: true,
				dataTransfer: transfer,
			}),
		);
	});
	const dialog = page.getByTestId("as-media-insert");
	await expect(dialog).toBeVisible();
	await expect(page.getByTestId("as-media-source")).toHaveValue(
		"/assets/uploads/image/drop-1.png",
	);
	const source = await lineText(page);
	expect(source).not.toContain("![");
	await page.keyboard.press("Escape");
});

test("media tabs support arrow keys and field errors are bound to inputs", async ({
	page,
}) => {
	await newDraft(page);
	await openInsert(page, "image");
	const imageTab = page.getByTestId("as-media-kind-image");
	const videoTab = page.getByTestId("as-media-kind-video");
	const audioTab = page.getByTestId("as-media-kind-audio");
	await imageTab.focus();
	await page.keyboard.press("ArrowRight");
	await expect(videoTab).toHaveAttribute("aria-selected", "true");
	await expect(videoTab).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await expect(audioTab).toHaveAttribute("aria-selected", "true");
	await page.keyboard.press("Home");
	await expect(imageTab).toHaveAttribute("aria-selected", "true");

	await videoTab.click();
	await page.getByTestId("as-media-insert-confirm").click();
	const source = page.getByTestId("as-media-source");
	await expect(source).toHaveAttribute("aria-invalid", "true");
	await expect(source).toHaveAttribute(
		"aria-describedby",
		"as-media-source-error",
	);
	await expect(page.locator("#as-media-source-error")).toContainText(
		"上传或填写媒体地址",
	);
	await source.fill("/assets/uploads/video/demo.mp4");
	await expect(source).not.toHaveAttribute("aria-invalid");
	await page.getByTestId("as-media-insert-confirm").click();
	const title = page.getByTestId("as-media-title");
	await expect(title).toHaveAttribute("aria-invalid", "true");
	await expect(page.locator("#as-media-title-error")).toContainText(
		"填写视频标题",
	);
});

test("clicking outside the media card closes it without changing the draft", async ({
	page,
}) => {
	await newDraft(page);
	const dialog = await openInsert(page, "image");
	await page.mouse.click(20, 780);
	await expect(dialog).toHaveCount(0);
	expect(await lineText(page)).not.toContain("![");
});
