import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

async function openImagePreview(page: Page) {
	await page.goto("/studio/write/?doc=guide", {
		waitUntil: "domcontentloaded",
	});
	await page.locator('[data-studio-ready="true"]').waitFor({ timeout: 30_000 });
	await page.getByTestId("as-open-syntax-library").click();
	await expect(page.getByTestId("as-syntax-sidebar")).toBeVisible();

	const search = page.locator(".asl-sidebar-filter input");
	await search.fill("引用式图片");
	const row = page
		.locator(".asl-quick-row")
		.filter({ hasText: "引用式图片" })
		.first();
	await expect(row).toBeVisible();
	await row.hover();

	const preview = page.locator(".asl-quick-preview");
	const host = preview.locator(".asl-native-preview");
	const frame = preview.locator("iframe");
	await expect(frame).toBeVisible({ timeout: 15_000 });
	await expect
		.poll(async () => Number(await host.getAttribute("data-preview-height")))
		.toBeGreaterThan(300);
	await expect(frame.contentFrame().locator("img")).toBeVisible({
		timeout: 15_000,
	});
	return { preview, host, frame };
}

test.describe("sidebar syntax preview", () => {
	test("sizes the native preview to its content and keeps every region in bounds", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1440, height: 1200 });
		const { preview, host, frame } = await openImagePreview(page);

		const metrics = await page.evaluate(() => {
			const box = (selector: string) => {
				const element = document.querySelector(selector);
				const rect = element?.getBoundingClientRect();
				return rect
					? {
							top: rect.top,
							bottom: rect.bottom,
							height: rect.height,
							scrollHeight: element?.scrollHeight ?? 0,
							clientHeight: element?.clientHeight ?? 0,
						}
					: null;
			};
			const iframe = document.querySelector<HTMLIFrameElement>(
				".asl-quick-preview iframe",
			);
			const doc = iframe?.contentDocument;
			return {
				library: box(".asl-library--sidebar"),
				preview: box(".asl-quick-preview"),
				host: box(".asl-quick-preview .asl-native-preview"),
				caption: box(".asl-quick-preview-caption"),
				list: box(".asl-quick-list"),
				footer: box(".asl-quick-footer"),
				entryHeight: Number(
					document
						.querySelector(".asl-quick-preview .asl-native-preview")
						?.getAttribute("data-preview-height") ?? 0,
				),
				iframe: doc
					? {
							scrollHeight: doc.documentElement.scrollHeight,
							clientHeight: doc.documentElement.clientHeight,
							scrollbarColor: getComputedStyle(doc.documentElement)
								.scrollbarColor,
						}
					: null,
				listScrollbar: (() => {
					const list = document.querySelector(".asl-quick-list");
					return list ? getComputedStyle(list).scrollbarColor : "auto";
				})(),
				innerWidth,
				scrollWidth: document.documentElement.scrollWidth,
			};
		});

		expect(metrics.entryHeight).toBeGreaterThan(300);
		expect(metrics.host?.height ?? 0).toBeGreaterThan(300);
		expect(metrics.host?.height ?? 0).toBeGreaterThanOrEqual(
			metrics.entryHeight - 1,
		);
		expect(metrics.caption?.top ?? -1).toBeGreaterThanOrEqual(
			(metrics.host?.bottom ?? 0) - 1,
		);
		expect(metrics.list?.top ?? -1).toBeGreaterThanOrEqual(
			(metrics.caption?.bottom ?? 0) - 1,
		);
		expect(
			metrics.footer?.bottom ?? Number.POSITIVE_INFINITY,
		).toBeLessThanOrEqual((metrics.library?.bottom ?? 0) + 1);
		expect(
			metrics.iframe?.scrollHeight ?? Number.POSITIVE_INFINITY,
		).toBeLessThanOrEqual((metrics.iframe?.clientHeight ?? 0) + 1);
		expect(metrics.listScrollbar).not.toBe("auto");
		expect(metrics.iframe?.scrollbarColor).not.toBe("auto");
		expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);

		await expect(preview).toHaveAttribute("data-preview-entry");
		await expect(host).not.toHaveAttribute("inert");
		await expect(frame).toHaveAttribute("tabindex", "0");
	});

	test("keeps a themed, independently scrollable preview at 390px", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		const { host, frame } = await openImagePreview(page);
		const hostBox = await host.boundingBox();
		expect(hostBox).not.toBeNull();
		const layout = await page.evaluate(() => {
			const rects = {
				library: document
					.querySelector(".asl-library--sidebar")
					?.getBoundingClientRect(),
				list: document
					.querySelector(".asl-quick-list")
					?.getBoundingClientRect(),
				footer: document
					.querySelector(".asl-quick-footer")
					?.getBoundingClientRect(),
			};
			const iframe = document.querySelector<HTMLIFrameElement>(
				".asl-quick-preview iframe",
			);
			const doc = iframe?.contentDocument;
			return {
				libraryBottom: rects.library?.bottom ?? 0,
				listTop: rects.list?.top ?? 0,
				listHeight: rects.list?.height ?? 0,
				footerBottom: rects.footer?.bottom ?? Number.POSITIVE_INFINITY,
				innerWidth,
				scrollWidth: document.documentElement.scrollWidth,
				iframeScrollable: Boolean(
					doc &&
						doc.documentElement.scrollHeight > doc.documentElement.clientHeight,
				),
				iframeScrollbarColor: doc
					? getComputedStyle(doc.documentElement).scrollbarColor
					: "",
			};
		});

		expect(layout.listTop).toBeGreaterThanOrEqual(
			(hostBox?.y ?? 0) + (hostBox?.height ?? 0) - 1,
		);
		expect(layout.listHeight).toBeGreaterThan(0);
		expect(layout.footerBottom).toBeLessThanOrEqual(layout.libraryBottom + 1);
		expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
		expect(layout.iframeScrollable).toBe(true);
		await expect(frame).toHaveAttribute("tabindex", "0");
		expect(layout.iframeScrollbarColor).not.toBe("auto");
	});

	test("keeps the sidebar structure accessible and free of native control leakage", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1440, height: 1200 });
		await openImagePreview(page);
		await expect(page.locator(".asl-quick-row").first()).toHaveJSProperty(
			"tagName",
			"LI",
		);
		await expect(page.getByTestId("as-syntax-quick-list")).toHaveJSProperty(
			"tagName",
			"UL",
		);
		const axe = await new AxeBuilder({ page })
			.include('[data-testid="as-syntax-sidebar"]')
			.analyze();
		expect(axe.violations).toEqual([]);

		await page.getByTestId("as-open-syntax-library").click();
		await expect(page.getByTestId("as-syntax-sidebar")).toHaveCount(0);
		await page.getByTestId("affine-markdown-editor").click();
		await page.keyboard.press("ControlOrMeta+End");
		await page.keyboard.type("/tip");
		await expect(page.getByTestId("as-slash-menu")).toBeVisible();
		expect(
			await page.locator(".cm-content").getAttribute("aria-expanded"),
		).toBeNull();
	});

	test("uses Chinese command and media labels", async ({ page }) => {
		await page.goto("/studio/write/?new=1", {
			waitUntil: "domcontentloaded",
		});
		await expect(page.getByTestId("affine-markdown-editor")).toBeVisible();
		await page.getByTestId("as-toolbar-insert").click();
		const menu = page.getByTestId("as-insert-menu");
		await expect(
			menu.getByRole("menuitem", { name: "关系图表", exact: true }),
		).toBeVisible();
		await expect(menu.getByText("Mermaid", { exact: true })).toHaveCount(0);
		await page.getByTestId("as-insert-image").click();
		const dialog = page.getByTestId("as-media-insert");
		await expect(dialog).toBeVisible();
		await expect(dialog.getByText("图片描述", { exact: true })).toBeVisible();
		await expect(dialog.getByText(/alt/i)).toHaveCount(0);
	});
});
