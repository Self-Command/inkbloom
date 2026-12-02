import { expect, test } from "@playwright/test";

test.describe("Structured data workspace", () => {
	test("loads every real data module with schema fields and nested editors", async ({
		page,
	}) => {
		await page.goto("/studio/data/", { waitUntil: "domcontentloaded" });
		const workspace = page.getByTestId("studio-data");
		await expect(workspace).toBeVisible();
		await expect(
			workspace.getByRole("heading", { name: "结构化数据" }),
		).toBeVisible();
		await expect(page.locator("[data-module-id]")).toHaveCount(9);
		await expect(page.locator('[data-module-id="friends"]')).toHaveAttribute(
			"data-active",
			"true",
		);
		await expect(page.locator(".as-data-row")).toHaveCount(3);
		await expect(page.locator(".as-data-row").first()).toContainText("Mizuki");
		await expect(page.locator('[data-field="title"] input')).toHaveValue(
			"Mizuki",
		);

		await page.locator('[data-module-id="compass"]').click();
		await expect(page.locator('[data-module-id="compass"]')).toHaveAttribute(
			"data-active",
			"true",
		);
		await expect(page.locator(".as-data-editor h2")).toContainText(
			"Development",
		);
		await expect(page.locator(".as-data-object-field")).toBeVisible();
		await expect(page.locator(".as-data-list-meta code")).toHaveText("4");

		await page.getByRole("button", { name: "新增记录" }).first().click();
		await expect(page.locator(".as-data-status")).toHaveAttribute(
			"data-state",
			"dirty",
		);
		await expect(page.getByRole("button", { name: "保存数据" })).toBeEnabled();
	});

	test("keeps the data source contract local and read-only until an explicit save", async ({
		page,
	}) => {
		const response = await page.request.get("/__studio/data/");
		expect(response.ok()).toBe(true);
		const body = (await response.json()) as {
			modules: Array<{
				id: string;
				sourcePath: string;
				hash: string;
				items: unknown[];
			}>;
		};
		expect(body.modules.map((module) => module.id)).toEqual([
			"friends",
			"projects",
			"skills",
			"devices",
			"games",
			"timeline",
			"compass",
			"anime",
			"music",
		]);
		for (const module of body.modules) {
			expect(module.sourcePath).toBe(`src/data/${module.id}.ts`);
			expect(module.hash).toMatch(/^[a-f0-9]{64}$/);
			expect(module.items.length).toBeGreaterThan(0);
		}
	});

	test("exposes anime and music local datasets alongside the original modules", async ({
		page,
	}) => {
		await page.goto("/studio/data/", { waitUntil: "domcontentloaded" });
		await expect(page.getByTestId("studio-data")).toBeVisible();
		await page.locator('[data-module-id="anime"]').click();
		await expect(page.locator('[data-module-id="anime"]')).toHaveAttribute(
			"data-active",
			"true",
		);
		await expect(page.locator(".as-data-row")).toHaveCount(5);
		await expect(page.locator(".as-data-row").first()).toContainText(
			"Lycoris Recoil",
		);
		await page.locator('[data-module-id="music"]').click();
		await expect(page.locator('[data-module-id="music"]')).toHaveAttribute(
			"data-active",
			"true",
		);
		await expect(page.locator(".as-data-row")).toHaveCount(4);
		await expect(page.locator('[data-field="source"]')).toBeVisible();
	});

	test("fits the mobile viewport and follows the Inkbloom dark theme", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto("/studio/data/", { waitUntil: "domcontentloaded" });
		await expect(page.getByTestId("studio-data")).toBeVisible();
		await expect(page.locator(".as-data-row").first()).toBeVisible();
		await page.locator(".as-header-actions select").selectOption("dark");
		await expect(page.locator("html")).toHaveClass(/dark/);
		await expect
			.poll(() =>
				page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
			)
			.toBe(true);
		await expect(page.locator(".as-data-modules")).toBeVisible();
		await expect(page.locator(".as-data-list")).toBeVisible();
		await page.locator('[data-item-index="0"]').click();
		await expect(page.locator(".as-data-editor")).toBeVisible();
	});
});
