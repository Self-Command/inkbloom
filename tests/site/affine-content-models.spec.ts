import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";

const DRAFT_PREFIX = "inkbloom.affine.document.v1.";
const EDITOR = "affine-markdown-editor";

const contentRoot = new URL("../../src/content/", import.meta.url).pathname
	.replace(/^\/([A-Za-z]:)/, "$1")
	.replaceAll("/", "\\");

function countFiles(directory: string, pattern: RegExp): number {
	return readdirSync(directory).reduce((count, name) => {
		const path = join(directory, name);
		if (statSync(path).isDirectory())
			return count + countFiles(path, pattern);
		return count + (pattern.test(name) ? 1 : 0);
	}, 0);
}

const expected = {
	post: countFiles(join(contentRoot, "posts"), /\.mdx?$/),
	moment: countFiles(join(contentRoot, "moments"), /\.md$/),
	series: countFiles(join(contentRoot, "series"), /\.md$/),
	page: countFiles(join(contentRoot, "spec"), /\.mdx?$/),
};

async function openFirstKind(page: Page, kind: string): Promise<string> {
	await page.goto(`/studio/?kind=${kind}`, { waitUntil: "domcontentloaded" });
	await expect(page.locator(`.as-content-kind[data-kind="${kind}"]`)).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await expect(page.locator(".as-document-item").first()).toHaveAttribute(
		"data-kind",
		kind,
	);
	const href = await page.locator(".as-doc-title").first().getAttribute("href");
	expect(href).toContain(`kind=${kind}`);
	await page.goto(href as string, { waitUntil: "domcontentloaded" });
	await expect(page.getByTestId(EDITOR)).toBeVisible();
	const id = new URL(page.url()).searchParams.get("doc");
	expect(id).toBeTruthy();
	return id as string;
}

async function storedDraft(page: Page, id: string) {
	return page.evaluate(
		(key) => JSON.parse(localStorage.getItem(key) ?? "null"),
		`${DRAFT_PREFIX}${id}`,
	);
}

async function appendFrontmatterField(page: Page, field: string) {
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+Home");
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("End");
	await page.keyboard.press("Enter");
	await page.keyboard.insertText(field);
}

test.describe("real Inkbloom content models", () => {
	test("content center exposes every real collection and preserves kind in writer links", async ({
		page,
	}) => {
		await page.goto("/studio/", { waitUntil: "domcontentloaded" });
		await page.locator('[data-studio-ready="true"]').waitFor();
		await expect(page.getByRole("heading", { name: "全部文档" })).toBeVisible();
		for (const [kind, count] of Object.entries(expected)) {
			const tab = page.locator(`.as-content-kind[data-kind="${kind}"]`);
			await expect(tab).toContainText(String(count));
		}

		await page.locator('.as-content-kind[data-kind="moment"]').click();
		await expect(page.locator(".as-document-item")).toHaveCount(
			expected.moment,
		);
		expect(
			await page
				.locator(".as-document-item")
				.evaluateAll((items) =>
					items.every((item) => item.getAttribute("data-kind") === "moment"),
				),
		).toBeTruthy();
		const momentHref = await page.locator(".as-doc-title").first().getAttribute("href");
		expect(momentHref).toContain("kind=moment");

		await page.locator('.as-content-kind[data-kind="series"]').click();
		await expect(page.locator(".as-document-item")).toHaveCount(expected.series);
		await page.locator('.as-content-kind[data-kind="page"]').click();
		await expect(page.locator(".as-document-item")).toHaveCount(expected.page);
		expect(await page.locator(".as-doc-title").first().getAttribute("href"))
			.toContain("kind=page");
		await expect(page).toHaveURL(/kind=page/);
	});

	test("page filter and mobile layout keep real data without horizontal overflow", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto("/studio/?kind=page", {
			waitUntil: "domcontentloaded",
		});
		await expect(page.locator(".as-document-item")).toHaveCount(expected.page);
		await expect(
			page.locator('.as-content-kind[data-kind="page"]'),
		).toHaveAttribute("aria-pressed", "true");
		await expect(page.locator(".as-document-item").first()).toHaveAttribute(
			"data-kind",
			"page",
		);
		await page.locator('.as-content-kind[data-kind="moment"]').click();
		await expect(page.locator(".as-document-item")).toHaveCount(
			expected.moment,
		);
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBeTruthy();
	});

	test("moments and series open without an invented article H1 and retain their own frontmatter", async ({
		page,
	}) => {
		await page.goto("/studio/?kind=moment", { waitUntil: "domcontentloaded" });
		await expect(
			page.locator('.as-content-kind[data-kind="moment"]'),
		).toHaveAttribute("aria-pressed", "true");
		await expect(page.locator(".as-document-item").first()).toHaveAttribute(
			"data-kind",
			"moment",
		);
		const moment = await page.locator(".as-doc-title").first().getAttribute("href");
		expect(moment).toBeTruthy();
		await page.goto(moment as string, { waitUntil: "domcontentloaded" });
		const editor = page.getByTestId("affine-markdown-editor");
		await expect(editor).toBeVisible();
		await expect(editor).toContainText("published:");
		await expect(editor.locator(".as-write-editor-title")).toHaveCount(0);

		await page.goto("/studio/?kind=series", { waitUntil: "domcontentloaded" });
		await expect(
			page.locator('.as-content-kind[data-kind="series"]'),
		).toHaveAttribute("aria-pressed", "true");
		await expect(page.locator(".as-document-item").first()).toHaveAttribute(
			"data-kind",
			"series",
		);
		const series = await page.locator(".as-doc-title").first().getAttribute("href");
		expect(series).toBeTruthy();
		await page.goto(series as string, { waitUntil: "domcontentloaded" });
		await expect(editor).toBeVisible();
		await expect(editor).toContainText("title:");
		await expect(editor).toContainText("defaultCategory:");
		await expect(editor.locator(".as-write-editor-title")).toHaveCount(0);
	});

	test("moment metadata form round-trips native fields and moment images", async ({
		page,
	}) => {
		const id = await openFirstKind(page, "moment");
		await appendFrontmatterField(page, "customMomentField: keep-me");
		await page.getByTestId("as-inspector-toggle").click();

		await expect(page.getByTestId("as-moment-status")).toBeVisible();
		await expect(page.getByTestId("as-moment-location")).toBeVisible();
		await expect(page.getByTestId("as-moment-mood")).toBeVisible();
		await expect(page.getByTestId("as-moment-images")).toBeVisible();
		await expect(page.getByTestId("as-metadata-slug")).toHaveCount(0);
		await expect(page.getByTestId("as-metadata-license")).toHaveCount(0);

		await page
			.getByTestId("as-moment-status")
			.locator("select")
			.selectOption("draft");
		const pinned = page
			.getByTestId("as-moment-pinned")
			.locator('button[role="switch"]');
		if ((await pinned.getAttribute("aria-checked")) !== "true")
			await pinned.click();
		await page.getByTestId("as-moment-published").fill("2026-11-30T09:42");
		await page.getByTestId("as-moment-location").fill("上海");
		await page
			.getByTestId("as-moment-mood")
			.fill("material-symbols:sentiment-excited-rounded");
		await page.getByTestId("as-moment-tags").fill("生活, 测试");

		await page.getByTestId("as-moment-image-add").click();
		await expect(page.getByTestId("as-moment-image-src-0")).toBeVisible();
		await page
			.getByTestId("as-moment-image-src-0")
			.fill("/images/albums/AcgExample/07.webp");
		await page.getByTestId("as-moment-image-alt-0").fill("测试图片");

		await page.getByTestId("as-save-draft").click();
		await expect
			.poll(async () => (await storedDraft(page, id))?.frontmatter)
			.toContain("location: 上海");
		const saved = await storedDraft(page, id);
		expect(saved.frontmatter).toContain("customMomentField: keep-me");
		expect(saved.frontmatter).toContain(
			"mood: material-symbols:sentiment-excited-rounded",
		);
		expect(saved.frontmatter).toContain("draft: true");
		expect(saved.frontmatter).toContain("pinned: true");
		expect(saved.frontmatter).toContain(
			"src: /images/albums/AcgExample/07.webp",
		);
		expect(saved.frontmatter).toContain("alt: 测试图片");
		expect(saved.frontmatter).not.toContain("title:");
		expect(saved.markdown.startsWith("# ")).toBeFalsy();

		await page.reload({ waitUntil: "domcontentloaded" });
		await page.locator('[data-studio-ready="true"]').waitFor();
		await page.getByTestId("as-inspector-toggle").click();
		await expect(page.getByTestId("as-moment-location")).toHaveValue("上海");
		await expect(page.getByTestId("as-moment-image-src-0")).toHaveValue(
			"/images/albums/AcgExample/07.webp",
		);

		await page.setViewportSize({ width: 390, height: 844 });
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBeTruthy();
	});

	test("series metadata form edits only series fields and preserves unknown frontmatter", async ({
		page,
	}) => {
		const id = await openFirstKind(page, "series");
		await appendFrontmatterField(page, "customSeriesField: keep-series");
		await page.getByTestId("as-inspector-toggle").click();

		await expect(page.getByTestId("as-series-title")).toBeVisible();
		await expect(page.getByTestId("as-series-category")).toBeVisible();
		await expect(page.getByTestId("as-series-status")).toBeVisible();
		await expect(page.getByTestId("as-series-description")).toBeVisible();
		await expect(page.getByTestId("as-metadata-slug")).toHaveCount(0);
		await expect(page.getByTestId("as-metadata-category")).toHaveCount(0);
		await expect(page.getByTestId("as-metadata-license")).toHaveCount(0);

		await page.getByTestId("as-series-title").fill("写作台测试系列");
		await page.getByTestId("as-series-category").fill("测试分类");
		await page
			.getByTestId("as-series-status")
			.locator("select")
			.selectOption("completed");
		await page.getByTestId("as-series-description").fill("系列说明测试");

		await page.getByTestId("as-save-draft").click();
		await expect
			.poll(async () => (await storedDraft(page, id))?.frontmatter)
			.toContain("title: 写作台测试系列");
		const saved = await storedDraft(page, id);
		expect(saved.frontmatter).toContain("customSeriesField: keep-series");
		expect(saved.frontmatter).toContain("status: completed");
		expect(saved.frontmatter).toContain("defaultCategory: 测试分类");
		expect(saved.frontmatter).toContain("description: 系列说明测试");
		expect(saved.frontmatter).not.toContain("category:");
		expect(saved.markdown.startsWith("# ")).toBeFalsy();

		await page.reload({ waitUntil: "domcontentloaded" });
		await page.locator('[data-studio-ready="true"]').waitFor();
		await page.getByTestId("as-inspector-toggle").click();
		await expect(page.getByTestId("as-series-title")).toHaveValue(
			"写作台测试系列",
		);
		await expect(page.getByTestId("as-series-category")).toHaveValue(
			"测试分类",
		);
	});

	test("page metadata form stays page-specific and saves without an injected H1", async ({
		page,
	}) => {
		const id = await openFirstKind(page, "page");
		await page.getByTestId("as-inspector-toggle").click();

		await expect(page.getByTestId("as-page-description")).toBeVisible();
		await expect(page.getByTestId("as-metadata-slug")).toHaveCount(0);
		await expect(page.getByTestId("as-metadata-category")).toHaveCount(0);
		await expect(page.getByTestId("as-metadata-license")).toHaveCount(0);
		await expect(page.getByTestId("as-metadata-status")).toHaveCount(0);

		await page.getByTestId("as-page-description").fill("页面摘要测试");
		await page.getByTestId("as-save-draft").click();
		await expect
			.poll(async () => (await storedDraft(page, id))?.frontmatter)
			.toContain("description: 页面摘要测试");
		const saved = await storedDraft(page, id);
		expect(saved.frontmatter).not.toContain("category:");
		expect(saved.frontmatter).not.toContain("license:");
		expect(saved.markdown.startsWith("# ")).toBeTruthy();
	});
});
