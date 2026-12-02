import { unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

test.use({ trace: "off" });

test.describe("writing desk external source reload", () => {
	test.describe.configure({ timeout: 90_000 });

	test("applies an approved external write without navigation or replacing focused typing", async ({
		page,
	}) => {
		const slug = `external-reload-${Date.now()}`;
		const relativePath = `src/content/posts/${slug}.md`;
		const absolutePath = resolve(process.cwd(), relativePath);
		const original = `---
title: "External reload probe"
published: 2026-12-01
---

# External reload probe

ORIGINAL_EXTERNAL_SENTINEL
`;
		const external = original.replace(
			"ORIGINAL_EXTERNAL_SENTINEL",
			"APPROVED_EXTERNAL_SENTINEL",
		);

		await writeFile(absolutePath, original, "utf8");
		const navigations: string[] = [];
		const fullReloadFrames: string[] = [];
		page.on("framenavigated", (frame) => {
			if (frame === page.mainFrame()) navigations.push(frame.url());
		});
		const cdp = await page.context().newCDPSession(page);
		await cdp.send("Network.enable");
		cdp.on("Network.webSocketFrameReceived", ({ response }) => {
			if (response.payloadData.includes('"type":"full-reload"')) {
				fullReloadFrames.push(response.payloadData);
			}
		});

		try {
			await page.goto(`/studio/write/?doc=${slug}`, {
				waitUntil: "domcontentloaded",
			});
			await expect(page.locator('[data-studio-ready="true"]')).toBeVisible();
			await page.evaluate(() => {
				(window as Window & { __writeGuardToken?: string }).__writeGuardToken =
					"alive";
			});
			const editor = page.getByTestId("affine-markdown-editor");
			await expect(editor).toBeVisible();
			await expect(editor).toContainText("ORIGINAL_EXTERNAL_SENTINEL");

			if (!(await page.locator(".as-librechat-panel").isVisible())) {
				await page.getByTestId("as-chat-toggle").click();
			}
			await expect(
				page
					.frameLocator(".as-librechat-panel > iframe")
					.locator('textarea[aria-label="消息输入"]'),
			).toBeVisible({ timeout: 60_000 });
			/** Vite may finish its cold-start reload after the editor is painted.
			 *  Establish the guard baseline only once the page and embedded chat
			 *  are stable, then prove that the authoring write itself adds no
			 *  navigation or full-reload. */
			await page.waitForTimeout(2_500);
			const navigationCount = navigations.length;
			const reloadCount = fullReloadFrames.length;

			await editor.click();
			await expect(editor).toBeFocused();
			await writeFile(absolutePath, external, "utf8");
			await expect(editor).toBeFocused();
			await page.waitForTimeout(3_000);
			await expect(editor).toBeFocused();
			await expect(editor).toContainText("ORIGINAL_EXTERNAL_SENTINEL");
			await expect(editor).not.toContainText("APPROVED_EXTERNAL_SENTINEL");

			await page.evaluate(() => {
				const focused = document.activeElement;
				if (focused instanceof HTMLElement) focused.blur();
			});
			await expect(editor).toContainText("APPROVED_EXTERNAL_SENTINEL", {
				timeout: 10_000,
			});
			expect(navigations).toHaveLength(navigationCount);
			expect(fullReloadFrames).toHaveLength(reloadCount);
			expect(
				await page.evaluate(
					() =>
						(window as Window & { __writeGuardToken?: string })
							.__writeGuardToken,
				),
			).toBe("alive");
		} finally {
			await unlink(absolutePath).catch(() => undefined);
		}
	});
});
