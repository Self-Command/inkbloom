import { expect, test } from "@playwright/test";
import { STUDIO_VIEW_LANGUAGE } from "../../src/components/organisms/affine-studio/studio-locale";
import {
	studioNavigationViews,
	studioViewLabel,
	studioViewPath,
} from "../../src/components/organisms/affine-studio/studio-views";

const expectedOrder = studioNavigationViews.map((view) =>
	studioViewLabel(view.id, STUDIO_VIEW_LANGUAGE),
);
const expectedPaths = studioNavigationViews.map((view) =>
	studioViewPath(view.id),
);

test("studio navigation uses short user-facing labels in workflow order", async ({
	page,
}) => {
	await page.goto("/studio/", { waitUntil: "domcontentloaded" });
	const nav = page.getByRole("navigation", { name: "工作空间" });
	const items = nav.locator("a");
	await expect(items).toHaveCount(studioNavigationViews.length);
	await expect(items).toHaveText(expectedOrder);
	expect(
		await items.evaluateAll((links) =>
			links.map((link) => new URL(link.href).pathname),
		),
	).toEqual(expectedPaths);
	await expect(page.locator(".as-breadcrumb > span").first()).toHaveText(
		"内容",
	);
	await expect(page.locator("#studio-main")).toHaveAttribute(
		"aria-label",
		"内容",
	);
});

test("short navigation labels fit a 390px sidebar without clipping", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/studio/write/", { waitUntil: "domcontentloaded" });
	const nav = page.getByRole("navigation", { name: "工作空间" });
	const measurements = await nav.locator("a").evaluateAll((links) =>
		links.map((link) => {
			const rect = link.getBoundingClientRect();
			return {
				text: (link.textContent ?? "").trim(),
				width: rect.width,
				scrollWidth: link.scrollWidth,
				clientWidth: link.clientWidth,
			};
		}),
	);
	expect(measurements.map((item) => item.text)).toEqual(expectedOrder);
	for (const item of measurements) {
		expect(item.width).toBeGreaterThan(0);
		expect(item.scrollWidth).toBeLessThanOrEqual(item.clientWidth);
	}
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBeTruthy();
	await nav.locator("a").last().scrollIntoViewIfNeeded();
	expect(
		await nav.evaluate(
			(element) =>
				element.scrollLeft + element.clientWidth >= element.scrollWidth - 1,
		),
	).toBeTruthy();
});
