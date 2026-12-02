import { expect, test } from "@playwright/test";

test.describe("writer Git publish panel", () => {
	test("opens the real repository status without writing or pushing", async ({
		page,
		request,
	}) => {
		const statusResponse = await request.get("/__studio/publish/status");
		expect(statusResponse.ok()).toBeTruthy();
		const status = (await statusResponse.json()) as {
			branch?: string;
			head?: string;
			files?: unknown[];
		};
		expect(typeof status.branch).toBe("string");
		expect(typeof status.head).toBe("string");
		expect(Array.isArray(status.files)).toBeTruthy();

		await page.goto("/studio/write/?doc=guide", {
			waitUntil: "domcontentloaded",
		});
		await expect(page.getByTestId("affine-markdown-editor")).toBeVisible();
		await page.getByTestId("as-publish-toggle").click();
		await expect(page.locator(".as-write-publish")).toBeVisible();
		await expect(page.locator(".as-publish")).toContainText("发布到 Git");
		await expect(page.locator(".as-publish")).toContainText(
			status.branch ?? "",
		);
		await expect(
			page.locator(".as-publish").getByRole("button", { name: "推送当前分支" }),
		).toBeVisible();
	});

	test("publish panel remains usable at 390px without writing", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto("/studio/write/?doc=guide", {
			waitUntil: "domcontentloaded",
		});
		await expect(page.getByTestId("affine-markdown-editor")).toBeVisible();
		await page.getByTestId("as-publish-toggle").click();
		const panel = page.locator(".as-write-publish");
		await expect(panel).toBeVisible();
		await expect(page.locator(".as-write-body")).not.toBeVisible();
		const box = await panel.boundingBox();
		expect(box?.width).toBeLessThanOrEqual(390);
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBeTruthy();
	});
});
