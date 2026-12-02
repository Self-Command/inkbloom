import { expect, type Page, test } from "@playwright/test";

const EDITOR = "affine-markdown-editor";

async function emptyDraft(page: Page) {
	await page.goto("/studio/write/?new=1", { waitUntil: "domcontentloaded" });
	const editor = page.getByTestId(EDITOR);
	await expect(editor).toHaveCount(1);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.press("Backspace");
	return editor;
}

function source(page: Page): Promise<string> {
	return page
		.locator(".cm-line")
		.allTextContents()
		.then((lines) => lines.join("\n"));
}

test("slash heading inserts only the block scaffold and keeps live typing", async ({
	page,
}) => {
	const editor = await emptyDraft(page);
	await page.keyboard.insertText("/一级标题");
	const command = page.locator('[data-entry-id="basic:heading-1"]').first();
	await expect(command).toBeVisible();
	await command.click();
	expect(await source(page)).toBe("# ");
	await page.keyboard.type("企业标题");
	expect(await source(page)).toBe("# 企业标题");
	await expect(editor).toBeFocused();
});

test("syntax palette applies structural commands without example prose", async ({
	page,
}) => {
	await emptyDraft(page);
	await page.getByTestId("as-toolbar-syntax-commands").click();
	const palette = page.getByTestId("as-toolbar-syntax-palette");
	await expect(palette).toBeVisible();
	await palette.getByLabel("搜索 Inkbloom 语法").fill("一级标题");
	await palette.getByLabel("搜索 Inkbloom 语法").press("Enter");
	expect(await source(page)).toBe("# ");
	await page.keyboard.type("结构标题");
	expect(await source(page)).toBe("# 结构标题");
});

test("slash media entries open the parameter card without inserting example Markdown", async ({
	page,
}) => {
	await emptyDraft(page);
	await page.keyboard.insertText("/图片");
	const command = page.locator('[data-entry-id="basic:image"]').first();
	await expect(command).toBeVisible();
	await command.click();
	await expect(page.getByTestId("as-media-insert")).toBeVisible();
	const current = await source(page);
	expect(current).not.toContain("![");
	expect(current).not.toContain("/images/albums/");
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("as-media-insert")).toHaveCount(0);
});

test("advanced toolbar commands insert empty scaffolds without example prose or media", async ({
	page,
}) => {
	const editor = await emptyDraft(page);
	const clear = async () => {
		await editor.click();
		await page.keyboard.press("ControlOrMeta+A");
		await page.keyboard.press("Backspace");
	};
	const chooseInsert = async (label: string) => {
		await page.getByTestId("as-toolbar-insert").click();
		await page.getByRole("menuitem", { name: label, exact: true }).click();
	};

	await chooseInsert("提示块");
	expect(await source(page)).toBe(":::tip[]\n\n:::");
	expect(await source(page)).not.toContain("正文");

	await clear();
	await chooseInsert("图片画廊");
	const gallery = await source(page);
	expect(gallery).toBe(':::grid{columns="2"}\n\n:::');
	expect(gallery).not.toContain("/images/albums/");

	await clear();
	await chooseInsert("行内公式");
	expect(await source(page)).toBe("$$");
	await page.keyboard.type("x^2");
	expect(await source(page)).toBe("$x^2$");
});

test("toolbar menus expose correct roles and arrow-key focus order", async ({
	page,
}) => {
	await emptyDraft(page);
	const blockTrigger = page.getByTestId("as-toolbar-block");
	await blockTrigger.click();
	await expect(blockTrigger).toHaveAttribute(
		"aria-controls",
		"as-cherry-block-menu",
	);
	await expect(
		page.locator(".as-cherry-block-menu [role='menuitemradio']").first(),
	).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(blockTrigger).toBeFocused();

	const insertTrigger = page.getByTestId("as-toolbar-insert");
	await insertTrigger.click();
	await expect(insertTrigger).toHaveAttribute(
		"aria-controls",
		"as-cherry-insert-menu",
	);
	await expect(
		page.locator(".as-cherry-insert-menu [role='menuitem']").first(),
	).toBeVisible();
	await page.keyboard.press("ArrowDown");
	expect(
		await page.evaluate(
			() => (document.activeElement as HTMLElement | null)?.dataset.testid,
		),
	).toBe("as-insert-link");
	await page.keyboard.press("ArrowDown");
	expect(
		await page.evaluate(
			() => (document.activeElement as HTMLElement | null)?.dataset.testid,
		),
	).toBe("as-insert-image");
	await page.keyboard.press("End");
	expect(
		await page.evaluate(() => document.activeElement?.getAttribute("role")),
	).toBe("menuitem");
	expect(
		await page.evaluate(
			() => (document.activeElement as HTMLElement | null)?.dataset.testid,
		),
	).not.toBe("as-insert-link");
	await page.keyboard.press("Escape");
	await expect(insertTrigger).toBeFocused();
});
