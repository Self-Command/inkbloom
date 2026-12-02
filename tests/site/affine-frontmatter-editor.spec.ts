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

test("date, link, image, rename, delete, reorder and secret boundaries stay in-place", async ({
	page,
}) => {
	const editor = await newDraft(page);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText(
		[
			"---",
			'title: "Property edit matrix"',
			"published: 2026-12-01",
			"website: https://example.com",
			"image: ./old-cover.jpg",
			"customField: kept",
			'passwordHash: "hash-secret"',
			"---",
			"",
			"# Body",
		].join("\n"),
	);
	await page.waitForTimeout(700);
	const initialUrl = page.url();
	await page.getByTestId("as-mode-live").click();
	const panel = page.getByTestId("as-frontmatter-properties");
	await expect(panel).toBeVisible({ timeout: 15_000 });

	await page
		.locator('[data-property-key="published"] input[type="date"]')
		.fill("2026-12-12");
	await page
		.locator('[data-property-key="website"] textarea')
		.fill("https://inkbloom.dev");
	await page.locator('[data-property-key="website"] textarea').blur();
	await expect(
		page.locator('[data-property-key="website"] textarea'),
	).toHaveValue("https://inkbloom.dev");
	await page
		.locator('[data-property-key="image"] input[type="url"]')
		.fill("./cover.webp");
	await page.locator('[data-property-key="image"] input[type="url"]').blur();
	await page.waitForTimeout(800);

	await page
		.locator('[data-property-key="customField"] .as-fp-property-name')
		.click();
	const rename = page.locator(".as-fp-key-input");
	await rename.fill("renamedField");
	await rename.press("Enter");
	await page.waitForTimeout(600);

	for (let step = 0; step < 4; step += 1) {
		await page
			.locator('[data-property-key="renamedField"] .as-fp-property-name')
			.click();
		await page.getByRole("button", { name: "上移" }).click();
		await page.waitForTimeout(350);
	}

	await page
		.locator('[data-property-key="website"] .as-fp-property-name')
		.click();
	await page.getByRole("button", { name: "删除属性" }).click();
	await page.getByRole("button", { name: "确认删除" }).click();
	await page.waitForTimeout(900);

	await expect(
		page.locator('[data-property-key="passwordHash"] .as-fp-property-name'),
	).toBeDisabled();
	await expect(panel).not.toContainText("hash-secret");
	await panel.getByRole("button", { name: "查看源码" }).click();
	await expect(panel.locator(".as-fp-source")).not.toContainText("hash-secret");
	await expect(page.url()).toBe(initialUrl);

	const source = await page.evaluate(
		(id) =>
			JSON.parse(
				localStorage.getItem(`inkbloom.affine.document.v1.${id}`) ?? "null",
			),
		new URL(page.url()).searchParams.get("draft"),
	);
	expect(source.frontmatter).toContain("published: 2026-12-12");
	expect(source.frontmatter).toContain("image: ./cover.webp");
	expect(source.frontmatter).toContain("renamedField: kept");
	expect(source.frontmatter).not.toContain("website: https://example.com");
	expect(source.frontmatter).toMatch(/passwordHash: "?hash-secret"?/);
	expect(source.frontmatter.indexOf("renamedField")).toBeLessThan(
		source.frontmatter.indexOf("image:"),
	);
	expect(source.frontmatter.indexOf("renamedField")).toBeGreaterThan(
		source.frontmatter.indexOf("website:"),
	);
});
