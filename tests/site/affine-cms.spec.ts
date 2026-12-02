import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const CONTENT_FILE =
	"/studio/files/?path=src%2Fcontent%2Fposts%2Fguide%2Findex.md";
const CODE_FILE = "/studio/files/?path=src%2Fconfig%2FsiteConfig.ts";

test.describe("Payload CMS file and version pages", () => {
	test.describe.configure({ timeout: 60_000 });

	test("files page exposes repository folders, filters and the Payload file inspector", async ({
		page,
	}) => {
		await page.goto("/studio/files/", { waitUntil: "domcontentloaded" });
		await expect(page.locator(".pl-page-heading h1")).toHaveText("文件");
		await expect(page.locator(".pl-files")).toBeVisible();
		await expect(page.locator(".gh-repository, .gh-file-layout")).toHaveCount(
			0,
		);
		await expect(page.locator(".pl-folder-pane")).toBeVisible();
		await expect(page.locator(".pl-file-table tbody tr").first()).toBeVisible();

		await page
			.locator(".pl-file-filters button")
			.filter({ hasText: "Markdown" })
			.click();
		await expect(page.locator(".pl-file-table tbody tr").first()).toBeVisible();

		await page.locator(".pl-file-filters button").first().click();
		await page.locator(".pl-search input").fill("guide");
		await expect(
			page.locator(".pl-file-link").filter({ hasText: "index.md" }),
		).toHaveCount(1);

		await page.getByRole("button", { name: "网格视图" }).click();
		await expect(page.locator(".pl-file-pane")).toHaveAttribute(
			"data-view",
			"grid",
		);
		await expect(page.locator(".pl-file-grid")).toBeVisible();
		await expect(page.locator(".pl-file-card")).not.toHaveCount(0);
	});

	test("Markdown files use the native Inkbloom renderer and link back to the writer", async ({
		page,
	}) => {
		await page.goto(CONTENT_FILE, { waitUntil: "domcontentloaded" });
		await expect(page.locator(".pl-file-inspector")).toBeVisible();
		await expect(page.locator(".pl-file-inspector")).toContainText("index.md");
		const preview = page.locator(".pl-native-preview");
		await expect(preview).toBeVisible({ timeout: 20_000 });
		await expect(
			preview.contentFrame().locator(".markdown-content h1"),
		).toContainText("Inkbloom Authoring & Usage Guide", {
			timeout: 20_000,
		});
		await expect(
			page.locator(".pl-inspector-actions").getByRole("link", {
				name: "在写作台打开",
			}),
		).toHaveAttribute("href", /\/studio\/write\/\?doc=guide/);

		await page
			.locator(".pl-source-toggle button")
			.filter({ hasText: "源码" })
			.click();
		await expect(page.locator(".pl-code-view")).toBeVisible();
		await expect(page.locator(".pl-code-view")).toContainText(
			"Inkbloom Authoring",
		);

		await page.getByRole("link", { name: "在写作台打开" }).click();
		await expect(page).toHaveURL(/\/studio\/write\/\?doc=guide/);
		await expect(page.getByTestId("affine-markdown-editor")).toBeVisible();
	});

	test("history table filters by author and opens Payload version comparison with diffs", async ({
		page,
	}) => {
		await page.goto("/studio/history/", { waitUntil: "domcontentloaded" });
		await expect(page.locator(".pl-page-heading h1")).toHaveText("历史");
		await expect(page.locator('[data-history-ready="true"]')).toBeVisible();
		expect(
			await page.locator(".pl-version-table tbody tr").count(),
		).toBeGreaterThan(20);

		const authorSelect = page.locator(".pl-list-header__actions select");
		const authors = await authorSelect.locator("option").allTextContents();
		expect(authors.length).toBeGreaterThan(1);
		await authorSelect.selectOption({ label: authors[1] });
		const filtered = page.locator(".pl-version-table tbody tr");
		await expect(filtered.first()).toBeVisible();
		await expect
			.poll(async () =>
				(
					await page
						.locator(".pl-version-table tbody .pl-author-cell")
						.allTextContents()
				).every((author) => author.includes(authors[1])),
			)
			.toBe(true);

		await authorSelect.selectOption({ label: "全部作者" });
		const firstMessage = await page
			.locator(".pl-version-link strong")
			.first()
			.textContent();
		if (!firstMessage) throw new Error("Commit message is missing");
		await page.locator(".pl-search input").first().fill(firstMessage);
		await expect(page.locator(".pl-version-table tbody tr")).toHaveCount(1);
		await page.locator(".pl-search input").first().fill("");

		await page.locator(".pl-version-link").nth(1).click();
		await expect(page.locator(".pl-version-detail")).toBeVisible();
		await expect(page.locator(".pl-version-compare")).toBeVisible();
		await expect(page.locator(".pl-diff-panel").first()).toBeVisible();
		await expect(page.locator(".pl-diff-panel__stats").first()).toBeVisible();
		await page.getByRole("button", { name: "全部提交" }).click();
		await expect(page.locator(".pl-version-list")).toBeVisible();
	});

	test("390px files and history keep their full page hierarchy without horizontal overflow", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(CONTENT_FILE, { waitUntil: "domcontentloaded" });
		await expect(page.locator(".pl-file-pane")).not.toBeVisible();
		await expect(page.locator(".pl-file-inspector")).toBeVisible();
		await expect(page.locator(".pl-mobile-back")).toBeVisible();
		await expect(page.locator(".pl-native-preview")).toBeVisible({
			timeout: 20_000,
		});
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBeTruthy();

		await page.locator(".pl-mobile-back").click();
		await expect(page.locator(".pl-file-pane")).toBeVisible();
		await page.goto("/studio/history/", { waitUntil: "domcontentloaded" });
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBeTruthy();
		await page.locator(".pl-version-link").first().click();
		await expect(page.locator(".pl-version-detail")).toBeVisible();
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBeTruthy();
	});

	test("light and dark themes preserve readable file and history surfaces", async ({
		page,
	}) => {
		await page.goto(CONTENT_FILE, { waitUntil: "domcontentloaded" });
		await expect(page.locator('[data-studio-ready="true"]')).toBeVisible();
		const inspector = page.locator(".pl-file-inspector");
		const lightText = await inspector.evaluate(
			(element) => getComputedStyle(element).color,
		);
		await page.locator(".as-header-actions select").selectOption("dark");
		await expect(page.locator("html")).toHaveClass(/dark/);
		const darkText = await inspector.evaluate(
			(element) => getComputedStyle(element).color,
		);
		expect(darkText).not.toBe(lightText);
		expect(
			await inspector.evaluate((element) => {
				const style = getComputedStyle(element);
				return style.backgroundColor !== style.color;
			}),
		).toBeTruthy();

		await page.goto("/studio/history/", { waitUntil: "domcontentloaded" });
		await expect(page.locator(".pl-version-table")).toBeVisible();
		const articleText = await page
			.locator(".pl-history")
			.evaluate((element) => getComputedStyle(element).color);
		const articleBackground = await page
			.locator(".pl-history")
			.evaluate((element) => getComputedStyle(element).backgroundColor);
		expect(articleText).not.toBe(articleBackground);
	});
});

for (const theme of ["light", "dark"] as const) {
	for (const target of [
		{ name: "files", path: CODE_FILE },
		{ name: "history", path: "/studio/history/?commit=971ddd4" },
	] as const) {
		test(`Payload ${target.name} passes WCAG 2 AA in ${theme}`, async ({
			page,
		}) => {
			await page.addInitScript(
				(value) => localStorage.setItem("theme", value),
				theme,
			);
			await page.goto(target.path, { waitUntil: "domcontentloaded" });
			expect(
				await page
					.locator("html")
					.evaluate((element) => element.classList.contains("dark")),
			).toBe(theme === "dark");
			await page.waitForTimeout(350);
			if (target.name === "files")
				await expect(page.locator(".pl-file-inspector")).toBeVisible();
			const result = await new AxeBuilder({ page })
				// The embedded document is the real public-site preview. Its
				// Expressive Code surfaces are covered by the site a11y suite.
				.exclude("iframe")
				.withTags(["wcag2a", "wcag2aa"])
				.analyze();
			expect(
				result.violations.map((violation) => ({
					id: violation.id,
					nodes: violation.nodes.map((node) => node.target.join(" ")),
				})),
			).toEqual([]);
		});
	}
}
