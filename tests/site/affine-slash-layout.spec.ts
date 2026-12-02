import { expect, type Page, test } from "@playwright/test";

const EDITOR = "affine-markdown-editor";

type Rect = {
	left: number;
	right: number;
	top: number;
	bottom: number;
	width: number;
	height: number;
};

type SlashGeometry = {
	menu: Rect | null;
	query: Rect;
	line: Rect;
	protectedRect: Rect;
	viewport: Rect;
	side: string | null;
	previewMode: string | null;
};

function intersects(left: Rect, right: Rect) {
	return !(
		left.right <= right.left ||
		left.left >= right.right ||
		left.bottom <= right.top ||
		left.top >= right.bottom
	);
}

async function openDraft(page: Page, body: string) {
	await page.goto("/studio/write/?new=1", { waitUntil: "domcontentloaded" });
	const editor = page.getByTestId(EDITOR);
	await expect(editor).toHaveCount(1);
	await expect(page).toHaveURL(/\?draft=[\w-]+$/);
	await editor.focus();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText(body);
	return editor;
}

async function slashGeometry(page: Page): Promise<SlashGeometry> {
	return page.evaluate(() => {
		const menu = document.querySelector<HTMLElement>(
			'[data-testid="as-slash-menu"]',
		);
		const lines = Array.from(
			document.querySelectorAll<HTMLElement>(".cm-line"),
		);
		const line =
			[...lines]
				.reverse()
				.find((candidate) => (candidate.textContent ?? "").includes("/")) ??
			document.querySelector<HTMLElement>(".cm-activeLine");
		if (!line) throw new Error("Unable to locate the active CodeMirror line");
		const text = line.textContent ?? "";
		const slash = text.lastIndexOf("/");
		if (slash < 0) throw new Error("Unable to locate the slash command");
		const locate = (target: number) => {
			const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
			let offset = 0;
			for (let node = walker.nextNode(); node; node = walker.nextNode()) {
				const length = node.textContent?.length ?? 0;
				if (target <= offset + length) {
					return { node, offset: target - offset };
				}
				offset += length;
			}
			throw new Error("Unable to map the slash command into rendered text");
		};
		const start = locate(slash);
		const end = locate(text.length);
		const range = document.createRange();
		range.setStart(start.node, start.offset);
		range.setEnd(end.node, end.offset);
		const query = range.getBoundingClientRect();
		const lineRect = line.getBoundingClientRect();
		const guard = {
			left: Math.min(query.left, lineRect.left) - 4,
			right: Math.max(query.right, lineRect.right) + 4,
			top: Math.min(query.top, lineRect.top) - 4,
			bottom: Math.max(query.bottom, lineRect.bottom) + 4,
		};
		const asRect = (rect: DOMRect): Rect => ({
			left: rect.left,
			right: rect.right,
			top: rect.top,
			bottom: rect.bottom,
			width: rect.width,
			height: rect.height,
		});
		const viewport = window.visualViewport;
		const viewportRect = {
			left: viewport?.offsetLeft ?? 0,
			top: viewport?.offsetTop ?? 0,
			right: (viewport?.offsetLeft ?? 0) + (viewport?.width ?? innerWidth),
			bottom: (viewport?.offsetTop ?? 0) + (viewport?.height ?? innerHeight),
		};
		return {
			menu: menu ? asRect(menu.getBoundingClientRect()) : null,
			query: asRect(query),
			line: asRect(lineRect),
			protectedRect: {
				...guard,
				width: guard.right - guard.left,
				height: guard.bottom - guard.top,
			},
			viewport: {
				...viewportRect,
				width: viewportRect.right - viewportRect.left,
				height: viewportRect.bottom - viewportRect.top,
			},
			side: menu?.dataset.side ?? null,
			previewMode: menu?.dataset.previewMode ?? null,
		};
	});
}

function expectInside(rect: Rect, viewport: Rect) {
	expect(rect.left).toBeGreaterThanOrEqual(viewport.left - 1);
	expect(rect.top).toBeGreaterThanOrEqual(viewport.top - 1);
	expect(rect.right).toBeLessThanOrEqual(viewport.right + 1);
	expect(rect.bottom).toBeLessThanOrEqual(viewport.bottom + 1);
}

const longDocument = [
	"# Slash menu geometry",
	"",
	...Array.from(
		{ length: 45 },
		(_, index) => `Paragraph ${index + 1}: keep the command visible.`,
	),
	"",
	"/",
].join("\n");

for (const viewport of [
	{ width: 1440, height: 900 },
	{ width: 1024, height: 768 },
	{ width: 390, height: 844 },
	{ width: 390, height: 520 },
]) {
	test(`slash menu never covers /query at ${viewport.width}x${viewport.height}`, async ({
		page,
	}) => {
		await page.setViewportSize(viewport);
		const editor = await openDraft(page, longDocument);
		const menu = page.getByTestId("as-slash-menu");
		await expect(menu).toBeVisible({ timeout: 8_000 });

		let geometry = await slashGeometry(page);
		expect(geometry.menu).not.toBeNull();
		expect(geometry.menu?.height).toBeGreaterThanOrEqual(
			viewport.width <= 700 ? 165 : 173,
		);
		expect(intersects(geometry.menu as Rect, geometry.query)).toBe(false);
		expect(intersects(geometry.menu as Rect, geometry.line)).toBe(false);
		expect(intersects(geometry.menu as Rect, geometry.protectedRect)).toBe(
			false,
		);
		expectInside(geometry.query, geometry.viewport);
		expectInside(geometry.menu as Rect, geometry.viewport);

		const side = geometry.side;
		const top = geometry.menu?.top;
		const previewMode = geometry.previewMode;
		await page.keyboard.type("mermaid");
		await expect(page.locator(".as-slash-item")).toHaveCount(1);
		if (previewMode !== "hidden")
			await expect(page.getByTestId("as-slash-preview")).toBeVisible({
				timeout: 15_000,
			});

		geometry = await slashGeometry(page);
		expect(geometry.side).toBe(side);
		expect(Math.abs((geometry.menu?.top ?? 0) - (top ?? 0))).toBeLessThan(1);
		expect(intersects(geometry.menu as Rect, geometry.protectedRect)).toBe(
			false,
		);
		expectInside(geometry.query, geometry.viewport);
		expectInside(geometry.menu as Rect, geometry.viewport);
		await expect(editor).toBeFocused();
	});
}

test("slash menu keyboard navigation is deterministic and keeps editor focus", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await openDraft(page, "# Keyboard commands\n\n/");
	const menu = page.getByTestId("as-slash-menu");
	await expect(menu).toBeVisible();
	await expect(menu).not.toHaveAttribute("role", "dialog");
	expect(
		await page.locator("#as-slash-listbox").getAttribute("tabindex"),
	).toBeNull();

	const first = await page
		.locator(".as-slash-item")
		.first()
		.getAttribute("data-entry-id");
	await page.keyboard.press("End");
	const last = await page
		.locator(".as-slash-item[aria-selected=true]")
		.getAttribute("data-entry-id");
	expect(last).not.toBe(first);
	await page.keyboard.press("Home");
	expect(
		await page
			.locator(".as-slash-item[aria-selected=true]")
			.getAttribute("data-entry-id"),
	).toBe(first);
	await page.keyboard.press("PageDown");
	const pageDownIndex = Number(
		await page
			.locator(".as-slash-item[aria-selected=true]")
			.getAttribute("data-command-index"),
	);
	expect(pageDownIndex).toBe(8);

	await page.keyboard.press("Escape");
	await expect(menu).toHaveCount(0);
	await expect(page.getByTestId(EDITOR)).toContainText("/");
	await expect(page.getByTestId(EDITOR)).toBeFocused();
});

test("Shift+Tab closes the slash menu without deleting the command", async ({
	page,
}) => {
	await openDraft(page, "# Keyboard commands\n\n/mermaid");
	const menu = page.getByTestId("as-slash-menu");
	await expect(menu).toBeVisible();
	await page.keyboard.press("Shift+Tab");
	await expect(menu).toHaveCount(0);
	await expect(page.getByTestId(EDITOR)).toContainText("/mermaid");
});

test("slash commands stay available after CJK text and in very short viewports", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 320 });
	await openDraft(page, "# 紧凑视口\n\n中文");
	await page.keyboard.type("/");
	const menu = page.getByTestId("as-slash-menu");
	await expect(menu).toBeVisible({ timeout: 8_000 });
	await expect(page.locator(".as-slash-item").first()).toBeVisible();
	const bounds = await menu.boundingBox();
	expect(bounds?.height ?? 0).toBeGreaterThan(100);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBe(true);
});
