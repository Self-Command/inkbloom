import { expect, type Page, test } from "@playwright/test";

const EDITOR = "affine-markdown-editor";

async function newDraft(page: Page) {
	await page.goto("/studio/write/?new=1", { waitUntil: "domcontentloaded" });
	await expect(page.getByTestId(EDITOR)).toHaveCount(1);
}

async function fillDocument(page: Page, source: string) {
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText(source);
	await page.waitForTimeout(500);
}

const manyBlocks = Array.from(
	{ length: 8 },
	(_, index) => `:::tip[Block ${index + 1}]
Advanced block ${index + 1}.
:::`,
).join("\n\nParagraph between blocks.\n\n");

test("virtualized live preview keeps iframe height after scrolling away and back", async ({
	page,
}) => {
	test.setTimeout(90_000);
	await newDraft(page);
	await fillDocument(page, `# Scroll regression\n\n${manyBlocks}\n\nEnd.`);
	await page.getByTestId("as-mode-live").click();

	const scroller = page.locator(".as-write .cm-scroller");
	await scroller.evaluate((element) => {
		element.scrollTop = 300;
	});
	await expect
		.poll(async () => page.locator(".as-live-shi-rone-block").count(), {
			timeout: 20_000,
		})
		.toBeGreaterThan(0);
	await expect
		.poll(async () => page.locator(".as-live-shi-rone-frame").count(), {
			timeout: 20_000,
		})
		.toBeGreaterThan(0);

	await scroller.evaluate((element) => {
		element.scrollTop = element.scrollHeight;
	});
	await page.waitForTimeout(1_200);
	await scroller.evaluate((element) => {
		element.scrollTop = 0;
	});

	await expect
		.poll(
			() =>
				page.evaluate(() => {
					const visible = [
						...document.querySelectorAll<HTMLElement>(
							".as-live-shi-rone-block",
						),
					].filter((block) => {
						const rect = block.getBoundingClientRect();
						return rect.bottom > 0 && rect.top < innerHeight;
					});
					return visible.every((block) => {
						const frame = block.querySelector<HTMLIFrameElement>("iframe");
						const preview = frame?.contentDocument?.querySelector<HTMLElement>(
							"#studio-native-preview",
						);
						if (!frame || !preview || frame.dataset.fitted !== "true")
							return false;
						const frameHeight = frame.getBoundingClientRect().height;
						const previewHeight = preview.getBoundingClientRect().height;
						return Math.abs(frameHeight - previewHeight) <= 2;
					});
				}),
			{ timeout: 20_000 },
		)
		.toBe(true);

	await expect(page.locator(".as-live-shi-rone-state:visible")).toHaveCount(0);
});

test("a range selection never reveals every advanced block", async ({ page }) => {
	await newDraft(page);
	await fillDocument(
		page,
		`# Selection isolation

:::tip[First]
First
:::

Middle one.

:::note[Second]
Second
:::

Middle two.

:::warning[Third]
Third
:::

End.`,
	);
	await page.getByTestId("as-mode-live").click();
	await expect(page.locator(".as-live-shi-rone-block")).toHaveCount(3);

	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await expect(page.locator(".as-live-shi-rone-block")).toHaveCount(3);
	await expect(editor).not.toContainText(":::tip");

	await page.keyboard.press("ArrowRight");
	await expect(page.locator(".as-live-shi-rone-block")).toHaveCount(3);

	const first = page.locator(".as-live-shi-rone-block").first();
	await first.scrollIntoViewIfNeeded();
	const box = await first.boundingBox();
	expect(box).not.toBeNull();
	await page.mouse.dblclick(box!.x + 24, box!.y + 24);
	await expect(page.locator(".as-live-shi-rone-block")).toHaveCount(2);
	const content = await editor.textContent();
	expect(content).toContain(":::tip");
	expect(content).not.toContain(":::note");
	expect(content).not.toContain(":::warning");
});
