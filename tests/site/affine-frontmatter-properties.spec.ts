import { expect, test, type Page } from "@playwright/test";

test.use({ trace: "off" });

const EDITOR = "affine-markdown-editor";

async function newDraft(page: Page) {
	await page.goto("/studio/write/?new=1", { waitUntil: "domcontentloaded" });
	const editor = page.getByTestId(EDITOR);
	await expect(editor).toBeVisible();
	await expect(page).toHaveURL(/\?draft=[\w-]+$/);
	return editor;
}

test.describe("frontmatter properties", () => {
	test.describe.configure({ timeout: 90_000 });

	test("renders typed values in live/reading modes without leaking sensitive source", async ({
		page,
	}) => {
		const editor = await newDraft(page);
		await editor.click();
		await page.keyboard.press("ControlOrMeta+A");
		await page.keyboard.insertText(
			[
				"---",
				'title: "Typed properties"',
				"published: 2026-12-01",
				"updated: 2026-12-02T10:30:00",
				"tags:",
				"  - design",
				"  - docs",
				"seriesOrder: 3",
				"pinned: true",
				"draft: false",
				"image: /images/albums/AcgExample/08.webp",
				"website: https://example.com",
				"meta:",
				'  owner: "Inkbloom"',
				'  token: "nested-token-secret"',
				'customField: "value"',
				'passwordHash: "hash-secret"',
				'token: "literal-token-value"',
				"---",
				"",
				"# Body",
			].join("\n"),
		);

		await page.getByTestId("as-mode-live").click();
		const live = page
			.locator('.as-live-inkbloom-block[data-kind="properties"]')
			.getByTestId("as-frontmatter-properties");
		await expect(live).toBeVisible({ timeout: 15_000 });
		await expect(live).toContainText("标题");
		await expect(live).toContainText("Typed properties");
		await expect(live).toContainText("发布日期");
		await expect(live).toContainText("更新时间");
		await expect(live).toContainText("2026");
		await expect(live).toContainText("#design");
		await expect(live).toContainText("#docs");
		await expect(live).toContainText("系列排序");
		await expect(live).toContainText("3");
		await expect(live).toContainText("置顶");
		await expect(live).toContainText("是");
		await expect(live).toContainText("草稿");
		await expect(live).toContainText("否");
		await expect(live.locator('a[href="https://example.com"]')).toHaveCount(1);
		await expect(live.locator("img")).toHaveCount(1);
		await expect(live).toContainText("customField");
		await expect(live).toContainText("访问密码");
		await expect(live).not.toContainText("hash-secret");
		await expect(live).not.toContainText("literal-token-value");
		await expect(live).not.toContainText("nested-token-secret");
		await expect(editor).not.toContainText("hash-secret");
		await expect(editor).not.toContainText("literal-token-value");
		await expect(editor).not.toContainText("nested-token-secret");

		await live.getByRole("button", { name: "查看源码" }).click();
		const source = live.locator(".as-fp-source");
		await expect(source).toBeVisible();
		await expect(source).toContainText("title: Typed properties");
		await expect(source).not.toContainText("hash-secret");
		await expect(source).not.toContainText("literal-token-value");
		await expect(source).not.toContainText("nested-token-secret");

		await page.getByTestId("as-mode-reading").click();
		const reading = page
			.locator(".as-write-reading-properties")
			.getByTestId("as-frontmatter-properties");
		await expect(reading).toBeVisible();
		await expect(reading).toContainText("Typed properties");
		await expect(reading).not.toContainText("hash-secret");
		await expect(reading).not.toContainText("literal-token-value");
		await expect(reading).not.toContainText("nested-token-secret");
		await expect(page.getByTestId("as-native-preview")).toBeVisible({
			timeout: 15_000,
		});
	});

	test("stays readable at 390px without horizontal overflow", async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		const editor = await newDraft(page);
		await editor.click();
		await page.keyboard.press("ControlOrMeta+A");
		await page.keyboard.insertText(
			[
				"---",
				'title: "Mobile properties"',
				"tags:",
				"  - mobile",
				"---",
				"",
				"# Mobile",
			].join("\n"),
		);
		await page.getByTestId("as-mode-live").click();
		const panel = page.getByTestId("as-frontmatter-properties");
		await expect(panel).toBeVisible({ timeout: 15_000 });
		const metrics = await page.evaluate(() => ({
			innerWidth: window.innerWidth,
			scrollWidth: document.documentElement.scrollWidth,
		}));
		expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
		await panel.scrollIntoViewIfNeeded();
		await page.screenshot({
			path: "C:/Users/BY9700/AppData/Local/Temp/inkbloom-frontmatter-verify-mobile.png",
		});
	});

	test("keeps malformed frontmatter recoverable instead of hiding it", async ({
		page,
	}) => {
		const editor = await newDraft(page);
		await editor.click();
		await page.keyboard.press("ControlOrMeta+A");
		await page.keyboard.insertText(
			[
				"---",
				"title: [broken",
				"---",
				"",
				"# Body",
			].join("\n"),
		);
		await page.getByTestId("as-mode-live").click();
		await page.waitForTimeout(1_200);
		const properties = page.getByTestId("as-frontmatter-properties");
		if ((await properties.count()) > 0) {
			await expect(properties).toContainText(/格式|错误|源码|broken/);
		} else {
			await expect(editor).toContainText("broken");
		}
	});

	test("edits typed properties in place and writes YAML without reloading", async ({
		page,
	}) => {
		const editor = await newDraft(page);
		await editor.click();
		await page.keyboard.press("ControlOrMeta+A");
		await page.keyboard.insertText(
			[
				"---",
				'title: "Original title"',
				"pinned: false",
				"tags:",
				"  - alpha",
				"---",
				"",
				"# Body",
			].join("\n"),
		);
		await page.getByTestId("as-mode-live").click();
		const panel = page.getByTestId("as-frontmatter-properties").first();
		await expect(panel).toBeVisible({ timeout: 15_000 });
		await page.evaluate(() => {
			(window as Window & { __studioNoReload?: boolean }).__studioNoReload =
				true;
		});
		const title = panel.getByRole("textbox", { name: "标题" });
		await title.fill("Edited title");
		await title.press("Tab");
		await expect(
			panel.getByRole("textbox", { name: "标题" }),
		).toHaveValue("Edited title");
		await panel.getByRole("checkbox", { name: "置顶" }).click();
		const tags = panel.getByRole("textbox", { name: "添加标签" });
		await tags.fill("beta");
		await tags.press("Enter");
		await panel.getByRole("button", { name: "添加属性" }).click();
		await page.getByRole("menuitem", { name: "数字" }).click();
		await expect
			.poll(async () => panel.innerText())
			.toContain("number");
		expect(
			await page.evaluate(
				() =>
					(window as Window & { __studioNoReload?: boolean })
						.__studioNoReload,
			),
		).toBe(true);
		await page.getByTestId("as-save-draft").click();
		const draftId = new URL(page.url()).searchParams.get("draft");
		expect(draftId).toBeTruthy();
		const saved = await page.evaluate((id) => {
			const raw = localStorage.getItem(`inkbloom.affine.document.v1.${id}`);
			return raw
				? (JSON.parse(raw) as {
						title: string;
						tags: string[];
						frontmatter?: string;
					})
				: null;
		}, draftId);
		expect(saved?.title).toBe("Edited title");
		expect(saved?.tags).toEqual(["alpha", "beta"]);
		expect(saved?.frontmatter).toMatch(/title: "?Edited title"?/);
		expect(saved?.frontmatter).toContain("pinned: true");
		expect(saved?.frontmatter).toContain("- beta");
		expect(saved?.frontmatter).toContain("number: null");
	});

	test("renames, reorders and deletes properties from the AFFiNE menu", async ({
		page,
	}) => {
		const editor = await newDraft(page);
		await editor.click();
		await page.keyboard.press("ControlOrMeta+A");
		await page.keyboard.insertText(
			[
				"---",
				'title: "Menu test"',
				"custom: value",
				"flag: true",
				"---",
				"",
				"# Body",
			].join("\n"),
		);
		await page.getByTestId("as-mode-live").click();
		const panel = page.getByTestId("as-frontmatter-properties").first();
		await expect(panel).toBeVisible({ timeout: 15_000 });
		await panel.getByRole("button", { name: "属性 custom" }).click();
		await panel.locator(".as-fp-key-input").fill("renamed");
		await panel.locator(".as-fp-key-input").press("Enter");
		await expect(
			panel.getByRole("button", { name: "属性 renamed" }),
		).toBeVisible();
		await panel.getByRole("button", { name: "属性 flag" }).click();
		await panel.getByRole("button", { name: "上移" }).click();
		await expect(
			panel.locator('[data-property-key="renamed"]'),
		).toHaveCount(1);
		await panel.getByRole("button", { name: "属性 renamed" }).click();
		await panel.getByRole("button", { name: "删除属性" }).click();
		await panel.getByRole("button", { name: "确认删除" }).click();
		await expect(
			panel.getByRole("button", { name: "属性 renamed" }),
		).toHaveCount(0);
		await page.getByTestId("as-save-draft").click();
		const draftId = new URL(page.url()).searchParams.get("draft");
		const saved = await page.evaluate((id) => {
			const raw = localStorage.getItem(`inkbloom.affine.document.v1.${id}`);
			return raw ? (JSON.parse(raw) as { frontmatter?: string }) : null;
		}, draftId);
		expect(saved?.frontmatter).not.toContain("custom:");
		expect(saved?.frontmatter).not.toContain("renamed:");
		expect(saved?.frontmatter).toContain("flag: true");
	});
});
