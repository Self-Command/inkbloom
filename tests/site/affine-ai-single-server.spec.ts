import { expect, test } from "@playwright/test";

test.use({ trace: "off" });

test.describe("AI single-server integration", () => {
	test.describe.configure({ timeout: 90_000 });

	test("AI shell is served from the Inkbloom origin and opens without login", async ({
		page,
	}) => {
		const upstreamRequests: string[] = [];
		page.on("request", (request) => {
			if (request.url().includes(":3080/")) {
				upstreamRequests.push(request.url());
			}
		});

		await page.goto("/studio/ai/", { waitUntil: "domcontentloaded" });
		const frame = page.locator(".as-librechat-host > iframe");
		await expect(frame).toBeVisible({ timeout: 60_000 });

		const sources = await frame.evaluate((element) => {
			const iframe = element as HTMLIFrameElement;
			return {
				src: iframe.src,
				origin: window.location.origin,
			};
		});
		expect(sources.src.startsWith(`${sources.origin}/studio/ai-app/`)).toBe(
			true,
		);
		expect(sources.src).not.toContain(":3080");

		const chat = page.frameLocator(".as-librechat-host > iframe");
		await expect(chat.locator('textarea[aria-label="消息输入"]')).toBeVisible({
			timeout: 60_000,
		});
		await expect(chat.locator("form#login-form")).toHaveCount(0);
		expect(upstreamRequests).toEqual([]);
	});

	test("writing sidebar reuses the same AI origin without login", async ({
		page,
	}) => {
		const upstreamRequests: string[] = [];
		page.on("request", (request) => {
			if (request.url().includes(":3080/")) {
				upstreamRequests.push(request.url());
			}
		});

		await page.goto("/studio/write/?doc=guide", {
			waitUntil: "domcontentloaded",
		});
		await expect(page.getByTestId("affine-markdown-editor")).toBeVisible();
		await page.waitForTimeout(600);
		await page.getByTestId("as-chat-toggle").click();
		const panel = page.locator(".as-librechat-panel");
		const frame = panel.locator("iframe");
		await expect(frame).toBeVisible({ timeout: 60_000 });
		await expect(
			page.frameLocator(".as-librechat-panel > iframe").locator(
				'textarea[aria-label="消息输入"]',
			),
		).toBeVisible({ timeout: 60_000 });
		await expect(
			page.frameLocator(".as-librechat-panel > iframe").locator(
				"form#login-form",
			),
		).toHaveCount(0);
		expect(upstreamRequests).toEqual([]);
	});
});
