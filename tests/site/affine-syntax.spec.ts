import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, type Page, test } from "@playwright/test";
import ts from "typescript";

type CatalogEntry = {
	id: string;
	source: string;
	name: string;
	section: string;
	format: string;
	previewRenderer?: string;
	supportedPreview: boolean;
};

async function loadCatalog(): Promise<{
	syntaxCatalog: CatalogEntry[];
	assertSyntaxCatalogCoverage: () => {
		entries: number;
		manifestFamilies: number;
		manifestForms: number;
	};
}> {
	const manifest = JSON.parse(
		readFileSync(
			new URL("../../src/plugins/markdown/manifest.json", import.meta.url),
			"utf8",
		),
	);
	const source = readFileSync(
		new URL(
			"../../src/components/organisms/affine-studio/syntax-catalog.ts",
			import.meta.url,
		),
		"utf8",
	);
	const compiled = ts.transpileModule(
		source.replace(
			/^import manifest from[^\n]+\n/m,
			`const manifest=${JSON.stringify(manifest)};\n`,
		),
		{
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
			},
		},
	);
	const sandbox = { exports: {} };
	runInNewContext(compiled.outputText, sandbox, {
		filename: "syntax-catalog.js",
	});
	return sandbox.exports as Awaited<ReturnType<typeof loadCatalog>>;
}

async function openLibrary(page: Page) {
	await page.goto("/studio/write/?new=1", { waitUntil: "domcontentloaded" });
	await expect(page.getByTestId("affine-markdown-editor")).toHaveCount(1);
	await expect(page.locator("astro-island[ssr] .as-app")).toHaveCount(0);
	await page.getByTestId("as-open-syntax-library").click();
	await expect(page.locator(".asl-library")).toBeVisible();
	await page.getByTestId("as-syntax-expand").click();
	await expect(page.getByTestId("as-syntax-fullscreen")).toBeVisible();
}

test("syntax catalog covers every manifest form without a fixed family count", async () => {
	const catalog = await loadCatalog();
	const coverage = catalog.assertSyntaxCatalogCoverage();
	expect(coverage.entries).toBe(catalog.syntaxCatalog.length);
	expect(coverage.entries).toBeGreaterThan(coverage.manifestForms);
	expect(coverage.manifestForms).toBeGreaterThan(coverage.manifestFamilies);
	expect(new Set(catalog.syntaxCatalog.map((entry) => entry.id)).size).toBe(
		coverage.entries,
	);
});

for (const viewport of [
	{ width: 1440, height: 1000 },
	{ width: 390, height: 844 },
]) {
	test(`syntax library categories, search, native preview, source, expansion and insertion at ${viewport.width}px`, async ({
		page,
	}) => {
		await page.setViewportSize(viewport);
		const catalog = await loadCatalog();
		await openLibrary(page);
		await expect(page.locator("article.asl-syntax-card")).toHaveCount(
			catalog.syntaxCatalog.length,
		);
		const categories = page.locator(".asl-category-nav");
		await expect(categories.locator("button")).toHaveCount(
			new Set(catalog.syntaxCatalog.map((entry) => entry.section)).size + 1,
		);
		await categories.locator("button").nth(1).click();
		await expect(page.locator("article.asl-syntax-card")).toHaveCount(
			catalog.syntaxCatalog.filter((entry) => entry.section === "basic").length,
		);
		await categories.locator("button").first().click();
		const search = page.locator(".asl-search-row input");
		await search.fill("variant:admonition:tip-label");
		const card = page.locator("article.asl-syntax-card");
		await expect(card).toHaveCount(1);
		await expect(card.locator("iframe.asl-preview-frame")).toBeVisible();
		const native = card.frameLocator("iframe.asl-preview-frame");
		await expect(native.locator(".m3-admonition")).toHaveCount(1);
		await expect(native.locator("main#studio-native-preview")).toHaveAttribute(
			"aria-label",
			/.+/,
		);
		await card.locator(".asl-card-footer button").first().click();
		const template =
			(await card.locator("pre.asl-card-source").textContent()) ?? "";
		expect(template).toContain(":::tip[");
		await card.locator(".asl-card-footer button").first().click();
		await card.locator(".asl-preview-expand button").click();
		await expect(page.locator(".asl-expanded")).toBeVisible();
		await expect(page.locator(".asl-expanded pre")).toHaveText(template);
		await expect(
			page.frameLocator(".asl-expanded iframe").locator(".m3-admonition"),
		).toHaveCount(1);
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBeTruthy();
		await page.locator(".asl-expanded-heading button").click();
		await expect(page.locator(".asl-library")).toHaveCount(0);
		await expect(page.getByTestId("affine-markdown-editor")).toContainText(
			":::tip[",
		);
		await expect(page.getByTestId("affine-markdown-editor")).not.toContainText(
			"这是一条 **带格式的** 消息。",
		);
	});
}

test("native MDX preview hydrates the exact Svelte component and imports its CSS", async ({
	page,
	request,
}) => {
	const catalog = await loadCatalog();
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto("/studio/preview/", { waitUntil: "domcontentloaded" });
	for (const entry of catalog.syntaxCatalog.filter((entry) =>
		entry.id.startsWith("mdx:client-"),
	)) {
		const response = await request.post("/__studio/preview/", {
			data: {
				markdown: entry.source,
				title: entry.name,
				format: "mdx",
				presentation: "gallery",
			},
		});
		expect(response.ok(), entry.id).toBeTruthy();
		const { html } = await response.json();
		await page.evaluate((source: string) => {
			document.body.innerHTML = "";
			const frame = document.createElement("iframe");
			frame.id = "syntax-hydration-audit";
			frame.width = "1100";
			frame.height = "800";
			frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
			frame.srcdoc = source;
			document.body.append(frame);
		}, html);
		const component = entry.source.includes("Switch") ? "Switch" : "Button";
		const frame = page.frameLocator("#syntax-hydration-audit");
		const island = frame.locator(
			`astro-island[component-url*="${component}.svelte"]`,
		);
		await expect(island).toBeAttached();
		if (entry.id !== "mdx:client-only")
			await island.evaluate((element) => element.scrollIntoView());
		await expect(island).not.toHaveAttribute("ssr", "", { timeout: 15_000 });
		if (component === "Switch") {
			const input = island.locator('input[type="checkbox"]');
			const before = await input.isChecked();
			await input.focus();
			await input.press("Space");
			expect(await input.isChecked()).toBe(!before);
			const width = await island
				.locator(".m3-switch__track")
				.evaluate((element) =>
					Number.parseFloat(getComputedStyle(element).width),
				);
			expect(width).toBeGreaterThan(30);
		} else {
			const height = await island
				.locator(".m3-button")
				.evaluate((element) =>
					Number.parseFloat(getComputedStyle(element).height),
				);
			expect(height).toBeGreaterThan(24);
		}
	}
});
