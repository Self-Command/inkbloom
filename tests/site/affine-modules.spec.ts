import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("Studio content module registry", () => {
	for (const viewport of [
		{ width: 1440, height: 1000 },
		{ width: 390, height: 844 },
	]) {
		test(`module catalog is a full responsive page at ${viewport.width}px`, async ({
			page,
		}) => {
			await page.setViewportSize(viewport);
			await page.goto("/studio/settings/", {
				waitUntil: "domcontentloaded",
			});
			await expect(
				page.locator('[data-settings-ready="true"]'),
			).toBeVisible();
			await page.locator('[data-settings-section="modules"]').click();

			const catalog = page.getByTestId("studio-modules");
			await expect(catalog).toBeVisible();
			await expect(catalog.locator(".ahs-module-card").first()).toBeVisible();
			await expect(catalog.locator(".ahs-module-group")).toHaveCount(5);
			await expect(catalog.locator('[data-module-id="posts"]')).toContainText(
				"src/content/posts/**/*.mdx",
			);
			await expect(
				catalog.locator('[data-module-id="moments"]'),
			).toHaveAttribute("data-status", "ready");
			await expect(
				catalog.locator('[data-module-id="git-history"]'),
			).toHaveAttribute("data-status", "ready");
			await expect(
				catalog.locator('[data-module-id="albums"]'),
			).toHaveAttribute("data-status", "external");
			await expect(
				catalog.locator('[data-module-id="categories"]'),
			).toHaveAttribute("data-status", "derived");
			await expect(
				page.getByRole("button", { name: "保存更改", exact: true }),
			).toHaveCount(0);

			expect(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
			).toBeTruthy();
			await expect
				.poll(async () =>
					catalog
						.locator(".ahs-module-card")
						.first()
						.evaluate((element) => element.getBoundingClientRect().width),
				)
				.toBeLessThanOrEqual(viewport.width);

			const a11y = await new AxeBuilder({ page })
				.include('[data-testid="studio-modules"]')
				.withTags(["wcag2a", "wcag2aa"])
				.analyze();
			expect(a11y.violations).toEqual([]);
		});
	}

	test("module metadata, theme and source panels stay readable in dark mode", async ({
		page,
	}) => {
		await page.goto("/studio/settings/", {
			waitUntil: "domcontentloaded",
		});
		await expect(
			page.locator('[data-settings-ready="true"]'),
		).toBeVisible();
		await page.locator('[data-settings-section="modules"]').click();
		await page.locator(".as-header-actions select").selectOption("dark");
		await expect(page.locator("html")).toHaveClass(/dark/);
		const card = page.locator('[data-module-id="posts"]');
		await expect(card).toBeVisible();
		const colors = await card.evaluate((element) => {
			const style = getComputedStyle(element);
			return {
				background: style.backgroundColor,
				color: style.color,
			};
		});
		expect(colors.background).not.toBe("rgba(0, 0, 0, 0)");
		expect(colors.color).not.toBe(colors.background);
		await expect(
			card.getByRole("link", { name: "打开站点页面" }),
		).toHaveAttribute("href", /\/archive\/$/);
	});
});
