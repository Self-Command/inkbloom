import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, type Page, test } from "@playwright/test";
import ts from "typescript";

type CommandEntry = {
	id: string;
	name: string;
	source: string;
	format: "markdown" | "mdx";
	section: string;
	manifestId: string | null;
	manifestFormIndex?: number;
};
function commandCatalog(): CommandEntry[] {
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
	).outputText;
	const context = { exports: { syntaxCatalog: [] as CommandEntry[] } };
	runInNewContext(compiled, context);
	return context.exports.syntaxCatalog;
}

const manifest = JSON.parse(
	readFileSync(
		new URL("../../src/plugins/markdown/manifest.json", import.meta.url),
		"utf8",
	),
) as { syntaxes: { id: string }[] };
const SYNTAX_COUNT = commandCatalog().length;

const DRAFT_PREFIX = "inkbloom.affine.document.v1.";
const EDITOR = "affine-markdown-editor";

async function newDraft(page: Page) {
	await page.goto("/studio/write/?new=1", { waitUntil: "domcontentloaded" });
	await expect(page.getByTestId(EDITOR)).toHaveCount(1);
	await expect(page).toHaveURL(/\?draft=[\w-]+$/);
	const id = new URL(page.url()).searchParams.get("draft");
	expect(id).toMatch(/^[\w-]{36}$/);
	return id as string;
}

async function storedDraft(page: Page, id: string) {
	return page.evaluate(
		(key) => JSON.parse(localStorage.getItem(key) ?? "null"),
		`${DRAFT_PREFIX}${id}`,
	);
}

async function editorSource(page: Page) {
	return (await page.locator(".cm-line").allTextContents()).join("\n");
}

const previewMarkdown = [
	"## Fresh native preview verification",
	"",
	":::tip[Pipeline verification]",
	"This text belongs to the current draft.",
	":::",
	"",
	"==Fresh native marker==",
	"",
	'```ts title="verification.ts" showLineNumbers',
	"const nativePreview = true;",
	"```",
].join("\n");

test("UUID draft preserves slash-inserted source across save and reopening", async ({
	page,
}) => {
	const id = await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText("# Source preservation verification\n\n");
	await page.keyboard.type("/mermaid");
	await expect(page.locator(".as-slash-item")).toHaveCount(1);
	await page.keyboard.press("Enter");
	await page.keyboard.press("ControlOrMeta+End");
	await page.keyboard.press("Enter");
	await page.keyboard.press("Enter");
	await page.keyboard.type("Retained after reopening.");
	await page.getByTestId("as-save-draft").click();
	const saved = await storedDraft(page, id);
	expect(saved.markdown).toContain("```mermaid");
	expect(saved.markdown).toContain("```");
	expect(saved.markdown).not.toContain("flowchart LR");
	expect(saved.markdown).toContain("Retained after reopening.");
	await page.reload({ waitUntil: "domcontentloaded" });
	await expect(editor).toHaveCount(1);
	await expect(editor).toContainText("Retained after reopening.");
	await expect(editor.locator(".as-write-editor-title")).toHaveText(
		"# Source preservation verification",
	);
	expect(saved.title).toBe("Source preservation verification");
	expect(saved.markdown).not.toContain("# Source preservation verification");
	await expect(
		page.locator(".as-write-document-heading, .as-write-title"),
	).toHaveCount(0);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+End");
	await page.getByTestId("as-inspector-toggle").click();
	await page.getByTestId("as-panel-syntax").click();
	await expect(page.getByTestId("as-syntax-sidebar")).toBeVisible();
	expect(await page.locator(".asl-quick-row").count()).toBeGreaterThan(
		manifest.syntaxes.length,
	);
	const firstRow = page.locator(".asl-quick-row").first();
	const firstEntry = commandCatalog()[0];
	await firstRow.hover();
	await expect(page.locator(".asl-quick-preview")).toHaveAttribute(
		"data-preview-entry",
		firstEntry.id,
	);
	await expect(page.locator(".asl-quick-preview iframe")).toBeVisible({
		timeout: 15_000,
	});
	await firstRow.locator(".as-tooltip button").click();
	await expect(page.getByTestId("as-syntax-sidebar")).toBeVisible();
	await expect(editor).toContainText("# Retained after reopening.");
	await expect(editor).not.toContainText("# 一级标题");
	await page.locator(".asl-library-header-actions button").last().click();
	await expect(page.getByTestId("as-syntax-sidebar")).toHaveCount(0);
	await page.getByTestId("as-save-draft").click();
	expect((await storedDraft(page, id)).markdown.length).toBeGreaterThan(
		saved.markdown.length,
	);
});

test("preview POST renders current Markdown through the native extensions pipeline", async ({
	request,
}) => {
	const response = await request.post("/__studio/preview/", {
		data: { markdown: previewMarkdown },
	});
	expect(response.ok()).toBeTruthy();
	const { html } = await response.json();
	expect(
		html.includes("Fresh native preview verification"),
		"preview must contain the submitted heading",
	).toBeTruthy();
	expect(html.includes("This text belongs to the current draft.")).toBeTruthy();
	expect(html.includes("m3-marker")).toBeTruthy();
	expect(html.includes("expressive-code")).toBeTruthy();
	expect(html.includes("verification.ts")).toBeTruthy();
	expect(html.includes("markdown-mermaid__fallback")).toBeTruthy();
	expect(html.includes("<!--STUDIO_PREVIEW_START-->")).toBeFalsy();
	expect(html.includes('src="/@id/astro:scripts/page.js"')).toBeFalsy();
});

test("preview displays fresh source and follows parent theme without duplicating editors", async ({
	page,
}) => {
	const failures: string[] = [];
	page.on("pageerror", (error) => failures.push(error.message));
	await newDraft(page);
	await page.getByTestId(EDITOR).click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText(
		`# Editor title inside the document\n\n${previewMarkdown}`,
	);
	await page.getByTestId("as-mode-reading").click();
	const frame = page.frameLocator('[data-testid="as-native-preview"]');
	await expect(
		frame
			.locator(".markdown-content h2")
			.filter({ hasText: "Fresh native preview verification" }),
	).toContainText("Fresh native preview verification", { timeout: 15_000 });
	await expect(frame.locator(".m3-marker")).toContainText(
		"Fresh native marker",
	);
	await expect(frame.locator(".expressive-code")).toBeVisible();
	await expect(frame.locator(".markdown-content h1")).toHaveCount(1);
	await expect(frame.locator(".markdown-content h1")).toContainText(
		"Editor title inside the document",
	);
	await page.locator(".as-header-actions select").selectOption("dark");
	await expect(page.locator("html")).toHaveClass(/dark/);
	await expect(frame.locator("html")).toHaveClass(/dark/);
	const parentPrimary = await page.evaluate(() =>
		getComputedStyle(document.documentElement)
			.getPropertyValue("--mc-primary")
			.trim(),
	);
	await expect
		.poll(async () =>
			frame
				.locator("html")
				.evaluate((element) =>
					getComputedStyle(element).getPropertyValue("--mc-primary").trim(),
				),
		)
		.toBe(parentPrimary);
	await page.getByTestId("as-mode-source").click();
	await expect(page.getByTestId(EDITOR)).toHaveCount(1);
	await page.getByTestId("as-mode-live").click();
	await expect(page.getByTestId(EDITOR)).toHaveCount(1);
	await expect(page.getByTestId("as-native-preview")).toHaveCount(0);
	await expect(page.locator(".cm-line.cm-atomic-h1").first()).toBeVisible();
	expect(failures).toEqual([]);
});

test("Obsidian live preview, source and reading modes share one editor without split view", async ({
	page,
}) => {
	await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText(
		[
			"# Live preview title",
			"",
			"A **strong** paragraph rendered in place.",
			"",
			"A :spoiler[secret] sentence with $x^2$ stays inline.",
			"",
			":::tip[Live note]",
			"Rendered by Inkbloom.",
			":::",
			"",
			"```mermaid",
			"flowchart LR",
			"  A --> B",
			"```",
			"",
			"Back to prose after the diagram.",
		].join("\n"),
	);

	await page.getByTestId("as-mode-live").click();
	const write = page.locator(".as-write");
	await expect(write).toHaveAttribute("data-editor-mode", "live");
	await expect(editor).toBeVisible();
	await expect(page.locator(".cm-line.cm-atomic-h1").first()).toBeVisible();
	await expect(page.getByTestId("as-native-preview")).toHaveCount(0);
	await expect(page.locator(".as-live-inkbloom-block").first()).toBeVisible({
		timeout: 15_000,
	});
	await expect(page.locator(".as-live-inkbloom-frame").first()).toBeVisible({
		timeout: 15_000,
	});
	const inlineFrame = page
		.locator(
			'.as-live-inkbloom-block[data-kind="inline"] .as-live-inkbloom-frame',
		)
		.first();
	await expect(inlineFrame).toBeVisible({ timeout: 15_000 });
	await expect(inlineFrame).toHaveAttribute("data-fitted", "true", {
		timeout: 15_000,
	});
	expect(
		(await inlineFrame.boundingBox())?.height ?? Number.POSITIVE_INFINITY,
	).toBeLessThan(40);
	const liveInline = page.frameLocator(
		'.as-live-inkbloom-block[data-kind="inline"] iframe',
	);
	await expect(liveInline.locator(".katex")).toBeVisible();
	await expect(liveInline.locator(".katex-mathml")).toHaveCSS(
		"position",
		"absolute",
	);
	await expect(liveInline.locator(".katex-mathml")).toHaveCSS("width", "1px");
	const liveMermaid = page.frameLocator(
		'.as-live-inkbloom-block[data-kind="fence"] iframe',
	);
	await expect(liveMermaid.locator(".markdown-mermaid")).toHaveAttribute(
		"data-mermaid-state",
		"ready",
		{ timeout: 15_000 },
	);
	await expect(liveMermaid.locator(".markdown-mermaid__fallback")).toBeHidden();
	const containerBlock = page
		.locator('.as-live-inkbloom-block[data-kind="container"]')
		.first();
	await expect(containerBlock).toBeVisible({ timeout: 15_000 });
	const blockChrome = await containerBlock.evaluate((element) => {
		const style = getComputedStyle(element);
		return {
			border: style.borderTopWidth,
			background: style.backgroundColor,
			margin: style.marginTop,
			radius: style.borderTopLeftRadius,
		};
	});
	expect(blockChrome).toEqual({
		border: "0px",
		background: "rgba(0, 0, 0, 0)",
		margin: "0px",
		radius: "0px",
	});
	await containerBlock.click();
	await expect(containerBlock).toBeVisible();
	await expect(editor).not.toContainText("Rendered by Inkbloom.");
	await containerBlock.dblclick();
	await expect(editor).toContainText(":::tip");
	await expect(editor).toContainText("Rendered by Inkbloom.");
	await expect(
		page.locator('.as-live-inkbloom-block[data-kind="container"]'),
	).toHaveCount(0);

	await page.getByTestId("as-mode-reading").click();
	await expect(write).toHaveAttribute("data-editor-mode", "reading");
	await expect(editor).not.toBeVisible();
	const frame = page.frameLocator('[data-testid="as-native-preview"]');
	await expect(frame.locator(".m3-admonition")).toBeVisible({
		timeout: 15_000,
	});
	await expect(frame.locator(".markdown-mermaid")).toBeVisible({
		timeout: 15_000,
	});
	await expect(frame.locator(".markdown-mermaid")).toHaveAttribute(
		"data-mermaid-state",
		"ready",
		{ timeout: 15_000 },
	);
	await expect(frame.locator(".markdown-mermaid__fallback")).toBeHidden();

	await page.getByTestId("as-mode-source").click();
	await expect(write).toHaveAttribute("data-editor-mode", "source");
	await expect(editor).toBeVisible();
	await expect(editor).toContainText(":::tip[Live note]");
	await expect(page.locator(".as-live-inkbloom-block")).toHaveCount(0);
	await expect(page.getByTestId("as-mode-live")).toHaveCount(1);
	await expect(page.getByTestId("as-mode-source")).toHaveCount(1);
	await expect(page.getByTestId("as-mode-reading")).toHaveCount(1);
	await expect(page.getByTestId("as-mode-split")).toHaveCount(0);
});

test("live preview resolves GFM references, footnotes and smart punctuation natively", async ({
	page,
}) => {
	await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText(
		[
			"# GFM context",
			"",
			"Read the [documentation][docs].",
			"",
			"![Local photograph][photo]",
			"",
			"A statement with a footnote[^note].",
			"",
			'"A quoted phrase" -- a pause --- and an ellipsis...',
			"",
			'[docs]: /about/ "Documentation"',
			"[photo]: /images/albums/AcgExample/08.webp",
			"[^note]: Supporting information for the statement.",
		].join("\n"),
	);
	await page.getByTestId("as-mode-live").click();
	await expect(page.locator(".as-live-inkbloom-block").first()).toBeVisible({
		timeout: 15_000,
	});
	await page.waitForTimeout(4_000);

	const seen = { link: false, image: false, footnote: false, smart: false };
	for (const frame of page.frames()) {
		if (frame === page.mainFrame()) continue;
		const text = await frame
			.locator("body")
			.innerText()
			.catch(() => "");
		if (text.includes("Read the documentation")) {
			seen.link = true;
			await expect(frame.locator('a[href="/about/"]')).toHaveCount(1);
		}
		if ((await frame.locator("img").count()) === 1) {
			seen.image = true;
		}
		if (text.includes("A statement with a footnote")) {
			seen.footnote = true;
			await expect(frame.locator(".footnotes")).toHaveCount(1);
		}
		if (text.includes("A quoted phrase")) {
			seen.smart = true;
			expect(text).toContain("\u2013 a pause \u2014");
			expect(text).toContain("\u2026");
		}
	}
	expect(seen).toEqual({
		link: true,
		image: true,
		footnote: true,
		smart: true,
	});
	await expect(editor).not.toContainText("[docs]:");
	await expect(editor).not.toContainText("[^note]:");
});

test("frontmatter renders as a typed properties panel in live and reading modes", async ({
	page,
}) => {
	const passwordKey = "password";
	const secretValue = "safe-hidden-value";
	await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText(
		[
			"---",
			'title: "Properties test"',
			"published: 2026-12-01",
			'description: "A summary"',
			"tags:",
			"  - design",
			"  - docs",
			"pinned: true",
			"draft: false",
			"image: /images/albums/AcgExample/08.webp",
			`${passwordKey}: ${JSON.stringify(secretValue)}`,
			'customField: "value"',
			"---",
			"",
			"# Body",
			"",
			"Property panel body.",
		].join("\n"),
	);
	await page.getByTestId("as-mode-live").click();
	const liveProperties = page
		.locator('.as-live-inkbloom-block[data-kind="properties"]')
		.getByTestId("as-frontmatter-properties");
	await expect(liveProperties).toBeVisible({ timeout: 15_000 });
	await expect(liveProperties).toContainText("文档属性");
	await expect(liveProperties).toContainText("A summary");
	await expect(liveProperties).toContainText("#design");
	await expect(liveProperties).toContainText("是");
	await expect(liveProperties).toContainText("已隐藏");
	await expect(liveProperties).toContainText("访问密码");
	await expect(liveProperties).not.toContainText(secretValue);
	await expect(liveProperties).not.toContainText(passwordKey);
	await expect(editor).not.toContainText(passwordKey);
	await liveProperties.getByRole("button", { name: "编辑属性" }).click();
	await expect(page.locator(".as-write-inspector")).toBeVisible();

	await liveProperties.getByRole("button", { name: "查看源码" }).click();
	const source = liveProperties.locator(".as-fp-source");
	await expect(source).toBeVisible();
	await expect(source).toContainText("title: Properties test");
	await expect(source).not.toContainText(secretValue);
	await expect(source).not.toContainText(passwordKey);

	await page.getByTestId("as-mode-reading").click();
	const readingProperties = page
		.locator(".as-write-reading-properties")
		.getByTestId("as-frontmatter-properties");
	await expect(readingProperties).toBeVisible();
	await expect(readingProperties).toContainText("文档属性");
	await expect(readingProperties).toContainText("#docs");
	await expect(readingProperties).not.toContainText(secretValue);
	await expect(readingProperties).not.toContainText(passwordKey);
	await expect(page.getByTestId("as-native-preview")).toBeVisible();
});

test("Atomic donor feature set renders GFM, media, tables and editing helpers in live preview", async ({
	page,
}) => {
	await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText(
		[
			"# Atomic donor contract",
			"",
			"- [ ] unfinished",
			"- [x] finished",
			"",
			"~~struck~~ ==highlighted== **strong** [link](https://example.com)",
			"",
			"| Name | Image |",
			"| --- | --- |",
			"| row | ![alt](/images/albums/AcgExample/07.webp) |",
			"",
			"![standalone](/images/albums/AcgExample/07.webp)",
			"",
			"```typescript",
			"const value: number = 1;",
			"```",
			"",
			"See [+annotation] and ==colored=={.error}.",
			"",
			"> [!NOTE]",
			"> Native alert rendering.",
		].join("\n"),
	);

	await page.getByTestId("as-mode-live").click();
	await expect(page.locator(".cm-line.cm-atomic-h1").first()).toBeVisible();
	await expect(page.locator(".cm-atomic-task-checkbox").first()).toBeVisible();
	await expect(page.locator(".cm-atomic-strike").first()).toBeVisible();
	await expect(page.locator(".cm-atomic-highlight").first()).toBeVisible();
	await expect(page.locator(".cm-atomic-strong").first()).toBeVisible();
	await expect(page.locator(".cm-atomic-link").first()).toBeVisible();
	await expect(page.locator(".cm-atomic-table").first()).toBeVisible();
	await expect(page.locator(".cm-atomic-image img").first()).toBeVisible();
	await expect(
		page.locator('.as-live-inkbloom-block[data-kind="fence"]').first(),
	).toBeVisible();
	await expect
		.poll(
			async () => {
				for (const frame of page.frames()) {
					if (
						(
							await frame
								.locator("body")
								.textContent()
								.catch(() => "")
						)?.includes("Native alert rendering")
					)
						return true;
				}
				return false;
			},
			{ timeout: 15_000 },
		)
		.toBe(true);
	const liveTokens = await page.locator(".cm-editor").evaluate((element) => {
		const live = getComputedStyle(element);
		const host = getComputedStyle(document.documentElement);
		return {
			fg: live.getPropertyValue("--atomic-editor-fg").trim(),
			hostFg: host.getPropertyValue("--on-surface").trim(),
			font: live.getPropertyValue("--atomic-editor-font").trim(),
			hostFont: host.getPropertyValue("--font-sans").trim(),
			keyword: live.getPropertyValue("--atomic-editor-hl-keyword").trim(),
			primary: host.getPropertyValue("--primary").trim(),
		};
	});
	expect(liveTokens.fg).toBe(liveTokens.hostFg);
	expect(liveTokens.font).toBe(liveTokens.hostFont);
	expect(liveTokens.keyword).toBe(liveTokens.primary);

	await page.locator(".cm-atomic-task-checkbox").first().click();
	await page.getByTestId("as-mode-source").click();
	await expect(editor).toBeVisible();
	await expect(editor).toContainText("- [x] unfinished");
	await expect(editor).toContainText("==highlighted==");
	await expect(editor).toContainText("~~struck~~");
	await expect(editor).toContainText("| Name | Image |");
	await expect(editor).toContainText("[+annotation]");
	await expect(editor).toContainText("==colored=={.error}");
});

test("Atomic table widget contains wide tables inside the mobile viewport", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	const columns = Array.from({ length: 10 }, (_, index) => `C${index + 1}`);
	await page.keyboard.insertText(
		[
			"# Wide table",
			"",
			`| ${columns.join(" | ")} |`,
			`| ${columns.map(() => "---").join(" | ")} |`,
			`| ${columns.map((column) => `${column} value`).join(" | ")} |`,
		].join("\n"),
	);
	await page.getByTestId("as-mode-live").click();
	const table = page.locator(".cm-atomic-table").first();
	await expect(table).toBeVisible();
	const metrics = await table.evaluate((element) => ({
		clientWidth: element.clientWidth,
		scrollWidth: element.scrollWidth,
		documentWidth: document.documentElement.scrollWidth,
		viewport: window.innerWidth,
	}));
	expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);
	expect(metrics.documentWidth).toBeLessThanOrEqual(metrics.viewport + 1);
});

test("Atomic donor smart lists, emphasis pairing and code fence helpers edit source only", async ({
	page,
}) => {
	await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	await page.getByTestId("as-mode-source").click();
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText("# Helpers\n\n");
	await page.keyboard.type("*");
	await page.keyboard.press(" ");
	await page.keyboard.type("smart list");
	await page.keyboard.press("Enter");
	await page.keyboard.type("continued");
	await page.keyboard.press("Enter");
	await page.keyboard.press("Enter");
	await page.keyboard.type("**");
	await page.keyboard.type("bold");
	await page.keyboard.type("**");
	await page.keyboard.press("ControlOrMeta+End");
	await page.keyboard.press("Enter");
	await page.keyboard.press("Enter");
	await page.keyboard.type("```");

	await expect(editor).toContainText("* smart list");
	await expect(editor).toContainText("continued");
	await expect(editor).toContainText("**bold**");
	await expect(editor).toContainText("```");
});

test("390px editor keeps document controls inside the viewport", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await newDraft(page);
	await page.getByTestId("as-mode-source").click();
	await page.getByTestId(EDITOR).click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText(
		"# A long document title that must fit the narrow screen\n\nMobile body.",
	);
	await expect(page.getByTestId("as-mode-split")).toHaveCount(0);
	const canvas = await page.locator(".as-write-codemirror").boundingBox();
	expect(canvas?.height).toBeGreaterThan(500);
	expect((canvas?.y ?? 0) + (canvas?.height ?? 0)).toBeLessThanOrEqual(845);
	await expect(page.getByTestId(EDITOR)).toBeVisible();
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBeTruthy();
	await page.getByTestId("as-inspector-toggle").click();
	await page.getByTestId("as-panel-syntax").click();
	await expect(page.getByTestId(EDITOR)).not.toBeVisible();
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBeTruthy();
	await page.locator(".asl-library-header-actions button").last().click();
	await expect(page.getByTestId(EDITOR)).toBeVisible();
});

const connectionKey = "inkbloom:ai:connection:v1";
const aiSource =
	"# AI document title\n\nOriginal sentence stays.\n\nTargetword";
const sseText = (text: string) =>
	`data: ${JSON.stringify({ type: "text", text })}\n\ndata: {"type":"done"}\n\n`;

async function configuredEditorAI(page: Page, selectLastWord = false) {
	await page.addInitScript(
		(key) =>
			sessionStorage.setItem(
				key,
				JSON.stringify({
					baseURL: "https://provider.example/v1",
					model: "editor-test-model",
					apiKey: "test-editor-key",
				}),
			),
		connectionKey,
	);
	await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText(aiSource);
	await page.keyboard.press("ControlOrMeta+End");
	if (selectLastWord)
		await page.keyboard.press("ControlOrMeta+Shift+ArrowLeft");
	await page.getByTestId("as-toolbar-ai").click();
	await expect(page.getByTestId("as-editor-ai")).toBeVisible();
}

test("editor AI requires a real connection and does not show sample generated text", async ({
	page,
}) => {
	await newDraft(page);
	await page.getByTestId("as-toolbar-ai").click();
	await expect(page.locator(".as-ai-menu .as-ai-connection")).toBeVisible();
	await expect(page.getByTestId("as-editor-ai-result")).toHaveCount(0);
	await expect(page.getByTestId("as-insert-example")).toHaveCount(0);
});

test("editor AI sends selected context and applies streamed output only to the captured range", async ({
	page,
}) => {
	const requests: Record<string, unknown>[] = [];
	await page.route("**/__studio/ai/", async (route) => {
		requests.push(route.request().postDataJSON());
		await route.fulfill({
			contentType: "text/event-stream",
			body: `data: {"type":"text","text":"Rewritten"}\n\ndata: {"type":"text","text":"word"}\n\ndata: {"type":"done"}\n\n`,
		});
	});
	await configuredEditorAI(page, true);
	await expect(page.getByTestId("as-editor-ai-selection")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await page.getByTestId("as-editor-ai-rewrite").click();
	await page.getByRole("tab", { name: "源文" }).click();
	await expect(page.getByTestId("as-editor-ai-result")).toHaveText(
		"Rewrittenword",
	);
	await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
	await page.getByTestId("as-editor-ai-copy").click();
	await expect
		.poll(() => page.evaluate(() => navigator.clipboard.readText()))
		.toBe("Rewrittenword");
	expect(requests[0].mode).toBe("editor");
	expect(requests[0].selection).toBe("Targetword");
	expect(requests[0]).not.toHaveProperty("tools");
	await page.getByTestId("as-editor-ai-replace").click();
	await expect(page.getByTestId(EDITOR)).toContainText(
		"Original sentence stays.",
	);
	await expect(page.getByTestId(EDITOR)).toContainText("Rewrittenword");
	await expect(page.getByTestId(EDITOR)).not.toContainText("Targetword");
	await expect(
		page.getByTestId(EDITOR).locator(".as-write-editor-title"),
	).toHaveText("# AI document title");
});

test("all editor AI operations and custom instructions send real requests; suggestions remain unapplied", async ({
	page,
}) => {
	const requests: {
		mode: string;
		messages: { content: string }[];
		document: { title: string };
	}[] = [];
	await page.route("**/__studio/ai/", async (route) => {
		requests.push(route.request().postDataJSON());
		await route.fulfill({
			contentType: "text/event-stream",
			body: sseText(`Generated suggestion ${requests.length}`),
		});
	});
	await configuredEditorAI(page, true);
	const selectionActions = [
		"rewrite",
		"summarize",
		"shorten",
		"expand",
		"syntax",
		"polish",
		"grammar",
		"simplify",
		"emojify",
		"explain",
		"comment",
	];
	for (const action of selectionActions) {
		await page.getByTestId(`as-editor-ai-${action}`).click();
		await expect(page.locator(".as-ai-result-tabs")).toBeVisible();
		await page.getByTestId("as-editor-ai-discard").click();
		await expect(page.getByTestId("as-editor-ai-prompt")).toBeVisible();
	}
	await page.getByTestId("as-editor-ai-translate").click();
	await page.getByRole("option", { name: "日语" }).click();
	await expect(page.locator(".as-ai-result-tabs")).toBeVisible();
	await page.getByTestId("as-editor-ai-discard").click();
	await page.getByTestId("as-editor-ai-tone").click();
	await page.locator(".as-ai-submenu > button").first().click();
	await expect(page.locator(".as-ai-result-tabs")).toBeVisible();
	await page.getByTestId("as-editor-ai-discard").click();

	await page.getByTestId("as-editor-ai-document").click();
	await page.getByTestId("as-editor-ai-continue").click();
	await expect(page.locator(".as-ai-result-tabs")).toBeVisible();
	await page.getByTestId("as-editor-ai-discard").click();

	await page.getByTestId("as-editor-ai-selection").click();
	await page
		.getByTestId("as-editor-ai-prompt")
		.fill("Preserve the conclusion and improve the transition.");
	await page.keyboard.press("Enter");
	await expect(page.locator(".as-ai-result-tabs")).toBeVisible();
	expect(requests).toHaveLength(15);
	expect(
		requests.every(
			(request) =>
				request.mode === "editor" &&
				request.document.title === "AI document title",
		),
	).toBeTruthy();
	expect(
		requests.some((request) =>
			request.messages[0].content.includes("Target language: 日语"),
		),
	).toBeTruthy();
	expect(requests[14].messages[0].content).toContain("Preserve the conclusion");
	await page.getByTestId("as-editor-ai-diff-tab").click();
	await expect(page.getByTestId("as-editor-ai-diff")).toBeVisible();
	await expect(
		page.locator('[data-testid="as-editor-ai-diff"] [data-kind="add"]').first(),
	).toBeVisible();
	await expect(page.getByTestId(EDITOR)).not.toContainText(
		"Generated suggestion 15",
	);
	await page.getByTestId("as-editor-ai-insert").click();
	await expect(page.getByTestId(EDITOR)).toContainText(
		"Generated suggestion 15",
	);
});

test("editor AI can retry provider errors and dismisses on editor interaction", async ({
	page,
}) => {
	let calls = 0;
	await page.route("**/__studio/ai/", async (route) => {
		calls++;
		await route.fulfill({
			contentType: "text/event-stream",
			body:
				calls === 1
					? 'data: {"type":"error","message":"Temporary provider failure"}\n\n'
					: sseText("A proposed replacement."),
		});
	});
	await configuredEditorAI(page);
	await page.getByTestId("as-editor-ai-summarize").click();
	await expect(page.getByTestId("as-editor-ai-error")).toContainText(
		"Temporary provider failure",
	);
	await page.getByTestId("as-editor-ai-retry").click();
	await page.getByRole("tab", { name: "源文" }).click();
	await expect(page.getByTestId("as-editor-ai-result")).toHaveText(
		"A proposed replacement.",
	);
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("as-editor-ai")).toHaveCount(0);
	await page.getByTestId(EDITOR).click();
	await page.keyboard.press("ControlOrMeta+End");
	await page.keyboard.type(" New author edit.");
	await expect(page.getByTestId(EDITOR)).toContainText("New author edit.");
	await expect(page.getByTestId(EDITOR)).not.toContainText(
		"A proposed replacement.",
	);
});

test("whole-document AI replacement keeps one title and raw Inkbloom directives", async ({
	page,
}) => {
	const replacement =
		"# Revised article title\n\n:::tip[Keep this exact source]\nRevised prose.\n:::\n\n:spoiler[42]\n\n```mermaid\nflowchart LR\n  A --> B\n```";
	await page.route("**/__studio/ai/", (route) =>
		route.fulfill({
			contentType: "text/event-stream",
			body: sseText(replacement),
		}),
	);
	await configuredEditorAI(page);
	await page.getByTestId("as-editor-ai-rewrite").click();
	await page.getByRole("tab", { name: "源文" }).click();
	await expect(page.getByTestId("as-editor-ai-result")).toContainText(
		"Keep this exact source",
	);
	await page.getByTestId("as-editor-ai-replace").click();
	await page.getByTestId("as-save-draft").click();
	const id = new URL(page.url()).searchParams.get("draft");
	const saved = await storedDraft(page, id as string);
	expect(saved.title).toBe("Revised article title");
	expect(saved.markdown).toContain(
		":::tip[Keep this exact source]\nRevised prose.\n:::",
	);
	expect(saved.markdown).toContain(":spoiler[42]");
	expect(saved.markdown).toContain("```mermaid\nflowchart LR\n  A --> B\n```");
	expect(saved.markdown).not.toContain("# Revised article title");
	await expect(
		page.getByTestId(EDITOR).locator(".as-write-editor-title"),
	).toHaveCount(1);
});

test("editor AI stop cancels a pending response without changing the document", async ({
	page,
}) => {
	let release = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route("**/__studio/ai/", async (route) => {
		await gate;
		try {
			await route.fulfill({
				contentType: "text/event-stream",
				body: sseText("Late text must not be inserted."),
			});
		} catch {
			/* The request was cancelled by the user. */
		}
	});
	await configuredEditorAI(page);
	await page.getByTestId("as-editor-ai-continue").click();
	await page.getByTestId("as-editor-ai-stop").click();
	release();
	await expect(page.getByTestId("as-editor-ai-stop")).toHaveCount(0);
	await expect(page.getByTestId(EDITOR)).not.toContainText(
		"Late text must not be inserted.",
	);
	await expect(page.getByTestId(EDITOR)).toContainText(
		"Original sentence stays.",
	);
});

test("editor AI blocks unknown Inkbloom directives end to end", async ({
	page,
}) => {
	await page.route("**/__studio/ai/", (route) =>
		route.fulfill({
			contentType: "text/event-stream",
			body: `data: {"type":"text","text":":::not-a-real-inkbloom-directive\\nUnsafe\\n:::"}\n\ndata: {"type":"error","message":"The response contains unsupported Inkbloom syntax: not-a-real-inkbloom-directive"}\n\n`,
		}),
	);
	await configuredEditorAI(page, true);
	await page.getByTestId("as-editor-ai-rewrite").click();
	await expect(page.getByTestId("as-editor-ai-error")).toContainText(
		"not-a-real-inkbloom-directive",
	);
	await expect(page.getByTestId("as-editor-ai-replace")).toBeDisabled();
	await expect(page.getByTestId("as-editor-ai-insert")).toBeDisabled();
	await expect(page.getByTestId(EDITOR)).not.toContainText(
		"not-a-real-inkbloom-directive",
	);
});

test("AFFiNE slash menu contains every catalog form and previews the hovered or keyboard-selected entry", async ({
	page,
}) => {
	const catalog = commandCatalog();
	const requests: { markdown: string; format: string; presentation: string }[] =
		[];
	page.on("request", (request) => {
		if (
			request.url().includes("/__studio/preview/") &&
			request.method() === "POST"
		)
			requests.push(request.postDataJSON());
	});
	await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText("# Slash menu document\n\n/");
	const menu = page.getByTestId("as-slash-menu");
	await expect(menu).toBeVisible();
	await expect(page.locator(".cm-tooltip-autocomplete")).toHaveCount(0);
	const ids = await page
		.locator(".as-slash-item")
		.evaluateAll((elements) =>
			elements.map((element) => element.getAttribute("data-entry-id")),
		);
	expect(ids.sort()).toEqual(catalog.map((entry) => entry.id).sort());
	const localizedNames = await page
		.locator(".as-slash-item strong")
		.allTextContents();
	const localizedDescriptions = await page
		.locator(".as-slash-item small")
		.allTextContents();
	expect(localizedNames.every((name) => /[\u3400-\u9fff]/u.test(name))).toBe(
		true,
	);
	expect(
		localizedDescriptions.every((description) =>
			/[\u3400-\u9fff]/u.test(description),
		),
	).toBe(true);
	const mermaid = catalog.find((entry) => entry.manifestId === "mermaid");
	expect(mermaid).toBeTruthy();
	await page.locator(`.as-slash-item[data-entry-id="${mermaid?.id}"]`).hover();
	await expect(page.locator(".as-slash-preview")).toHaveAttribute(
		"data-preview-entry",
		mermaid?.id ?? "",
	);
	await expect(
		page
			.getByTestId("as-slash-preview")
			.contentFrame()
			.locator(".markdown-mermaid"),
	).toBeVisible({ timeout: 15_000 });
	expect(
		requests.some(
			(request) =>
				request.markdown.includes("flowchart LR") &&
				request.presentation === "gallery",
		),
	).toBeTruthy();
	await page.keyboard.press("Escape");
	await expect(menu).toHaveCount(0);
	await page.keyboard.press("Backspace");
	await page.keyboard.type("/admonition");
	await expect(page.locator(".as-slash-item").first()).toBeVisible();
	const first = await page
		.locator(".as-slash-item")
		.first()
		.getAttribute("data-entry-id");
	await page.keyboard.press("ArrowDown");
	const second = await page
		.locator(".as-slash-item[aria-selected=true]")
		.getAttribute("data-entry-id");
	expect(second).not.toBe(first);
	await expect(page.locator(".as-slash-preview")).toHaveAttribute(
		"data-preview-entry",
		second ?? "",
	);
	await expect(page.getByTestId("as-slash-preview")).toBeVisible({
		timeout: 15_000,
	});
	await page.keyboard.press("Tab");
	await expect(menu).toHaveCount(0);
	await page.getByTestId("as-save-draft").click();
	const saved = await storedDraft(
		page,
		new URL(page.url()).searchParams.get("draft") as string,
	);
	expect(saved.markdown).toContain(":::tip[]\n\n:::");
	expect(saved.markdown).not.toContain("部署前检查");
	expect(saved.markdown).not.toContain("::: warning");
});

test("slash and gallery MDX insertion promote document format; frontmatter inserts outside article prose", async ({
	page,
}) => {
	const catalog = commandCatalog();
	const mdx = catalog.find((entry) => entry.format === "mdx");
	const metadata = catalog.find((entry) => entry.section === "metadata");
	expect(mdx).toBeTruthy();
	expect(metadata).toBeTruthy();
	const id = await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText(
		`# Preserved article title\n\nKeep the original article prose.\n\n/${mdx?.id}`,
	);
	await expect(page.locator(".as-slash-item")).toHaveCount(1);
	await page.keyboard.press("Enter");
	await page.getByTestId("as-save-draft").click();
	let saved = await storedDraft(page, id);
	expect(saved.format).toBe("mdx");
	expect(saved.markdown).toContain("Card");
	expect(saved.markdown).toContain("@components/atoms/display/Card.svelte");
	expect(saved.markdown).toContain("一张 Inkbloom 卡片");
	await editor.click();
	await page.keyboard.press("ControlOrMeta+End");
	await page.keyboard.insertText(`\n\n/${metadata?.id}`);
	await expect(page.locator(".as-slash-item")).toHaveCount(1);
	await page.keyboard.press("Enter");
	await page.getByTestId("as-save-draft").click();
	saved = await storedDraft(page, id);
	expect(saved.frontmatter).toContain("title: Preserved article title");
	expect(saved.frontmatter).toContain("description: 一段简短描述");
	expect(saved.title).toBe("Preserved article title");
	expect(saved.markdown).toContain("Keep the original article prose.");
	expect(saved.markdown).not.toContain("title: Preserved article title");
	expect(saved.markdown).not.toContain("文章正文。");
	await expect(editor.locator(".as-write-editor-title")).toHaveText(
		"# Preserved article title",
	);
	await page.getByTestId("as-open-syntax-library").click();
	await page.getByTestId("as-syntax-expand").click();
	await page.locator(".asl-search-row input").fill(mdx?.id ?? "");
	await expect(page.locator(".asl-syntax-card")).toHaveCount(1);
	await page.locator(".asl-card-footer button").last().click();
	await expect(editor).toBeVisible();
	await page.getByTestId("as-save-draft").click();
	expect((await storedDraft(page, id)).format).toBe("mdx");
});

test("mobile slash menu keeps a real selected preview inside a compact viewport popover", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText("# Mobile commands\n\n/mermaid");
	const menu = page.getByTestId("as-slash-menu");
	await expect(menu).toBeVisible();
	await expect(page.getByTestId("as-slash-preview")).toBeVisible({
		timeout: 15_000,
	});
	const bounds = await menu.boundingBox();
	expect(bounds?.x).toBeGreaterThanOrEqual(0);
	expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(390);
	expect((bounds?.y ?? 0) + (bounds?.height ?? 0)).toBeLessThanOrEqual(844);
	expect(bounds?.height).toBeLessThan(610);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBeTruthy();
	await page.locator(".as-slash-item").click();
	await expect(menu).toHaveCount(0);
	await expect(editor).toContainText("```mermaid");
	await expect(editor).not.toContainText("flowchart LR");
});

test("writer syntax sidebar is fully Chinese, previewable, and opens the full library", async ({
	page,
}) => {
	await newDraft(page);
	await page.getByTestId("as-open-syntax-library").click();
	const sidebar = page.getByTestId("as-syntax-sidebar");
	await expect(sidebar).toBeVisible();
	await expect(page.getByTestId("as-syntax-quick-list")).toBeVisible();
	await expect(page.locator(".asl-quick-row")).toHaveCount(SYNTAX_COUNT);
	const allLabels = await page
		.locator(".asl-quick-text strong")
		.allTextContents();
	const allDescriptions = await page
		.locator(".asl-quick-text small")
		.allTextContents();
	const categoryLabels = await page
		.locator(".asl-sidebar-categories button")
		.allTextContents();
	expect(allLabels).toHaveLength(SYNTAX_COUNT);
	expect(allDescriptions).toHaveLength(SYNTAX_COUNT);
	expect(allLabels.every((label) => /[\u3400-\u9fff]/u.test(label))).toBe(true);
	expect(
		allDescriptions.every((description) =>
			/[\u3400-\u9fff]/u.test(description),
		),
	).toBe(true);
	expect(categoryLabels.every((label) => /[\u3400-\u9fff]/u.test(label))).toBe(
		true,
	);
	await page.locator(".asl-sidebar-filter input").fill("视频");
	const rows = page.locator(".asl-quick-row");
	await expect(rows.first()).toBeVisible();
	const labels = await rows.locator(".asl-quick-text strong").allTextContents();
	expect(labels.length).toBeGreaterThan(0);
	expect(labels.every((label) => /[\u3400-\u9fff]/u.test(label))).toBe(true);
	await rows.first().hover();
	const activeLabel = await rows
		.first()
		.locator(".asl-quick-text strong")
		.textContent();
	await expect(page.locator(".asl-quick-preview")).toHaveAttribute(
		"data-preview-entry",
		await rows.first().getAttribute("data-entry-id"),
	);
	await expect(page.locator(".asl-quick-preview iframe")).toBeVisible({
		timeout: 15_000,
	});
	await expect(
		page
			.locator(".asl-quick-preview iframe")
			.contentFrame()
			.locator(".markdown-content h1"),
	).toContainText(activeLabel ?? "");
	await page.getByTestId("as-syntax-expand").click();
	await expect(page.getByTestId("as-syntax-fullscreen")).toBeVisible();
	await expect(page.locator(".asl-syntax-card")).toHaveCount(SYNTAX_COUNT);
	await expect(page.locator(".asl-syntax-card").first()).toContainText(
		"一级标题",
	);
	await page.locator(".asl-library-header-actions button").last().click();
	await expect(page.getByTestId(EDITOR)).toBeVisible();
});

test("full post metadata round-trips frontmatter, preserves unknown fields, and redacts encryption from preview", async ({
	page,
}) => {
	const previewPayloads: Array<{ markdown: string }> = [];
	await page.route("**/__studio/preview/", async (route) => {
		previewPayloads.push(route.request().postDataJSON());
		await route.fulfill({
			contentType: "application/json",
			body: JSON.stringify({
				html: '<!doctype html><html><body><main id="metadata-preview">Preview</main></body></html>',
			}),
		});
	});
	const id = await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText(
		[
			"---",
			"title: Original metadata",
			"published: 2026-11-29T12:00:00",
			"customField: keep-me",
			"---",
			"# Full metadata",
			"",
			"Body remains in the editor.",
		].join("\n"),
	);
	await page.getByTestId("as-inspector-toggle").click();
	await expect(page.getByTestId("as-metadata-status")).toBeVisible();
	await page.getByTestId("as-metadata-category").fill("技术");
	await page.getByTestId("as-metadata-tags").fill("写作, 教程");
	await page
		.getByTestId("as-metadata-status")
		.locator("select")
		.selectOption("published");
	await page
		.getByTestId("as-metadata-pinned")
		.locator('button[role="switch"]')
		.click();
	await page.getByTestId("as-metadata-published").fill("2026-11-30T09:30");
	await page.getByTestId("as-metadata-published-at").fill("2026-11-30T09:35");
	await page.getByTestId("as-metadata-updated").fill("2026-11-30T10:00");
	await page.getByTestId("as-metadata-description").fill("完整元数据测试");
	await page
		.getByTestId("as-metadata-image")
		.fill("/images/albums/AcgExample/07.webp");
	await page.getByTestId("as-metadata-series").fill("写作指南");
	await page.getByTestId("as-metadata-series-order").fill("2");
	await page
		.getByTestId("as-metadata-encrypted")
		.locator('button[role="switch"]')
		.click();
	await page.getByTestId("as-metadata-password").fill("secret-password");
	await page.getByTestId("as-metadata-password-hint").fill("与写作有关");
	await page.getByTestId("as-metadata-permalink").fill("/guides/metadata/");
	await page.getByTestId("as-metadata-alias").fill("metadata-desk");
	await page.getByTestId("as-metadata-lang").fill("zh_CN");
	await page.getByTestId("as-metadata-license").fill("CC BY 4.0");
	await page
		.getByTestId("as-metadata-license-url")
		.fill("https://creativecommons.org/licenses/by/4.0/");
	await page.getByTestId("as-metadata-license-author").fill("Inkbloom");
	await page
		.getByTestId("as-metadata-license-source")
		.fill("https://example.com/source");
	await page.getByTestId("as-mode-reading").click();
	await expect.poll(() => previewPayloads.length).toBeGreaterThan(0);
	const previewMarkdown = previewPayloads.at(-1)?.markdown ?? "";
	expect(previewMarkdown).toContain("customField: keep-me");
	expect(previewMarkdown).not.toContain("secret-password");
	expect(previewMarkdown).not.toContain("password:");
	await page.getByTestId("as-save-draft").click();
	let saved = await storedDraft(page, id);
	expect(saved.frontmatter).toContain("customField: keep-me");
	expect(saved.frontmatter).toContain("category: 技术");
	expect(saved.frontmatter).toContain("pinned: true");
	expect(saved.frontmatter).toContain("description: 完整元数据测试");
	expect(saved.frontmatter).toContain("series: 写作指南");
	expect(saved.frontmatter).toContain("seriesOrder: 2");
	expect(saved.frontmatter).toContain("encrypted: true");
	expect(saved.frontmatter).toContain("password: secret-password");
	expect(saved.frontmatter).toContain("permalink: /guides/metadata/");
	expect(saved.frontmatter).toContain("alias: metadata-desk");
	expect(saved.frontmatter).toContain("lang: zh_CN");
	expect(saved.frontmatter).toContain("license:");
	await expect(editor).toContainText("customField: keep-me");
	await expect(editor).toContainText("# Full metadata");
	await page
		.getByTestId("as-metadata-encrypted")
		.locator('button[role="switch"]')
		.click();
	await page.getByTestId("as-save-draft").click();
	saved = await storedDraft(page, id);
	expect(saved.frontmatter).not.toContain("password:");
	expect(saved.frontmatter).not.toContain("encrypted:");
});

test("post metadata validation blocks invalid series order and malformed links", async ({
	page,
}) => {
	await newDraft(page);
	await page.getByTestId("as-inspector-toggle").click();
	const alert = page.locator(".as-write-validation");
	await page.getByTestId("as-metadata-series-order").fill("-1");
	await page.getByTestId("as-save-draft").click();
	await expect(alert).toBeVisible();
	await expect(alert).toContainText("日期、系列顺序和链接");
	await page.getByTestId("as-metadata-series-order").fill("2");
	await page.getByTestId("as-metadata-license-url").fill("not a valid URL");
	await page.getByTestId("as-save-draft").click();
	await expect(alert).toBeVisible();
	await page
		.getByTestId("as-metadata-license-url")
		.fill("https://creativecommons.org/licenses/by/4.0/");
	await page.getByTestId("as-save-draft").click();
	await expect(alert).toHaveCount(0);
});

test("complete Markdown toolbar edits headings, lists, tables and links without a rich-text model", async ({
	page,
}) => {
	await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText("# Toolbar test\n\nAlpha beta gamma.");
	await page.keyboard.press("ControlOrMeta+Home");
	await page.keyboard.press("End");
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("Home");
	for (let index = 0; index < "Alpha".length; index++)
		await page.keyboard.press("Shift+ArrowRight");

	await page.getByTestId("as-toolbar-bold").click();
	await expect(editor).toContainText("**Alpha** beta gamma.");
	await expect(page.getByTestId("as-toolbar-bold")).toHaveClass(/is-active/);

	await page.getByTestId("as-toolbar-bullet").click();
	await expect(editor).toContainText("- **Alpha** beta gamma.");
	await page.getByTestId("as-toolbar-block").click();
	await page.getByRole("menuitemradio", { name: "二级标题" }).click();
	await expect(editor).toContainText("## **Alpha** beta gamma.");
	await page.keyboard.press("ArrowRight");

	await page.getByTestId("as-toolbar-insert").click();
	await page.getByTestId("as-insert-table").click();
	await page.getByRole("button", { name: "2 × 3" }).click();
	await expect(editor).not.toContainText("列 1");
	await expect(editor).toContainText("| --- | --- | --- |");

	await page.keyboard.press("ControlOrMeta+End");
	await page.keyboard.press("Enter");
	await page.keyboard.press("Enter");
	await page.keyboard.type("Link here");
	await page.keyboard.press("ControlOrMeta+Shift+ArrowLeft");
	await page.getByTestId("as-toolbar-insert").click();
	await page.getByTestId("as-insert-link").click();
	await expect(editor).toContainText("[here]()");
	await page.keyboard.type("https://example.com/docs");
	await expect(editor).toContainText("[here](https://example.com/docs)");

	await page.getByRole("button", { name: "撤销" }).click();
	await expect(editor).not.toContainText("https://example.com/docs");
	await page.getByRole("button", { name: "重做" }).click();
	await expect(editor).toContainText("[here](https://example.com/docs)");

	await page.keyboard.press("ControlOrMeta+End");
	await page.keyboard.press("Enter");
	await page.getByTestId("as-toolbar-insert").click();
	await page.getByTestId("as-insert-footnote").click();
	await expect(editor).toContainText("[^1]");
	await expect(editor).toContainText("[^1]:");
	await expect(editor).not.toContainText("脚注内容");

	await page.getByTestId("as-toolbar-syntax").click();
	await expect(page.getByTestId("as-syntax-sidebar")).toBeVisible();
});

test("formatting commands insert syntax-only scaffolds and keep the caret inside", async ({
	page,
}) => {
	await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	const clear = async () => {
		await editor.click();
		await page.keyboard.press("ControlOrMeta+A");
		await page.keyboard.press("Backspace");
	};
	const expectInlineScaffold = async (
		testId: string,
		scaffold: string,
		typed: string,
		result: string,
	) => {
		await clear();
		await page.getByTestId(testId).click();
		expect(await editorSource(page)).toBe(scaffold);
		await page.keyboard.type(typed);
		expect(await editorSource(page)).toBe(result);
	};

	await clear();
	await page.getByTestId("as-toolbar-block").click();
	await page.getByRole("menuitemradio", { name: "一级标题" }).click();
	expect(await editorSource(page)).toBe("# ");
	await page.keyboard.type("Enterprise title");
	expect(await editorSource(page)).toBe("# Enterprise title");

	await expectInlineScaffold("as-toolbar-bold", "****", "strong", "**strong**");
	await expectInlineScaffold(
		"as-toolbar-italic",
		"**",
		"emphasis",
		"*emphasis*",
	);
	await expectInlineScaffold(
		"as-toolbar-inline-code",
		"``",
		"const ready = true",
		"`const ready = true`",
	);
	await expectInlineScaffold(
		"as-toolbar-highlight",
		"====",
		"marked",
		"==marked==",
	);

	await clear();
	await page.getByTestId("as-toolbar-bullet").click();
	expect(await editorSource(page)).toBe("- ");
	await page.keyboard.type("List item");
	expect(await editorSource(page)).toBe("- List item");

	await clear();
	await page.getByTestId("as-toolbar-task").click();
	expect(await editorSource(page)).toBe("- [ ] ");
	await page.keyboard.type("Task item");
	expect(await editorSource(page)).toBe("- [ ] Task item");

	await clear();
	await page.getByTestId("as-toolbar-quote").click();
	expect(await editorSource(page)).toBe("> ");
	await page.keyboard.type("Quoted");
	expect(await editorSource(page)).toBe("> Quoted");

	await clear();
	await page.getByTestId("as-toolbar-insert").click();
	await page.getByTestId("as-insert-link").click();
	expect(await editorSource(page)).toBe("[]()");
	await page.keyboard.type("Docs");
	expect(await editorSource(page)).toBe("[Docs]()");

	await clear();
	await page.getByTestId("as-toolbar-insert").click();
	await page.getByTestId("as-insert-table").click();
	await page.getByRole("button", { name: "2 × 3" }).click();
	const table = await editorSource(page);
	expect(table).not.toContain("列 1");
	expect(table).not.toContain("A | B");
	expect(table).not.toContain("| 1 | 2 |");
	expect(table).toContain("| --- | --- | --- |");

	await clear();
	await page.getByTestId("as-toolbar-insert").click();
	await page.getByTestId("as-insert-code").click();
	await page.getByTestId("as-code-language-python").click();
	expect(await editorSource(page)).toContain("```python");
	await page.keyboard.type("print('ok')");
	expect(await editorSource(page)).toContain("print('ok')");
});

test("selection AI quick action opens the assistant, sends real selection context and previews a diff", async ({
	page,
}) => {
	const requests: Record<string, unknown>[] = [];
	await page.route("**/__studio/ai/", async (route) => {
		requests.push(route.request().postDataJSON());
		await route.fulfill({
			contentType: "text/event-stream",
			body: sseText("A polished passage"),
		});
	});
	await page.addInitScript(
		(key) =>
			sessionStorage.setItem(
				key,
				JSON.stringify({
					baseURL: "https://provider.example/v1",
					model: "toolbar-ai-model",
					apiKey: "toolbar-ai-key",
				}),
			),
		connectionKey,
	);
	await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText("# AI toolbar test\n\nA rough passage");
	await page.keyboard.press("ControlOrMeta+End");
	await page.keyboard.press("ControlOrMeta+Shift+ArrowLeft");

	await expect(page.getByTestId("as-selection-ai")).toBeVisible();
	await page.getByTestId("as-selection-ai-open").click();
	await expect(page.getByTestId("as-editor-ai")).toBeVisible();
	await expect(page.getByTestId("as-editor-ai-selection")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await page.getByTestId("as-editor-ai-polish").click();
	await page.getByRole("tab", { name: "源文" }).click();
	await expect(page.getByTestId("as-editor-ai-result")).toHaveText(
		"A polished passage",
	);
	expect(requests).toHaveLength(1);
	expect(requests[0].selection).toBe("passage");
	expect(requests[0].mode).toBe("editor");
	expect(
		(requests[0].messages as Array<{ content: string }>)[0].content,
	).toContain("Polish");
	await page.getByTestId("as-editor-ai-diff-tab").click();
	await expect(page.getByTestId("as-editor-ai-diff")).toContainText(
		"A polished passage",
	);
	await expect(
		page.locator('[data-testid="as-editor-ai-diff"] > div[data-kind="remove"]'),
	).toContainText("passage");
});

test("Cherry selection bubble applies inline Markdown without losing the editor", async ({
	page,
}) => {
	await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText("# Bubble\n\nAlpha beta");
	await page.keyboard.press("ControlOrMeta+End");
	await page.keyboard.press("Home");
	for (let index = 0; index < "Alpha".length; index++)
		await page.keyboard.press("Shift+ArrowRight");
	await expect(page.getByTestId("as-selection-ai")).toBeVisible();
	await page.getByTestId("as-selection-bold").click();
	await expect(editor).toContainText("**Alpha**");
	await expect(editor).toBeFocused();
});

test("formatting toolbar inherits the Inkbloom font and light/dark semantic colors", async ({
	page,
}) => {
	await newDraft(page);
	await page.locator(".as-header-actions select").selectOption("light");
	const toolbar = page.getByTestId("as-format-toolbar");
	const bodyFont = await page.evaluate(
		() => getComputedStyle(document.body).fontFamily,
	);
	const toolbarFont = await toolbar.evaluate(
		(element) => getComputedStyle(element).fontFamily,
	);
	const lightBackground = await toolbar.evaluate(
		(element) => getComputedStyle(element).backgroundColor,
	);
	expect(toolbarFont).toBe(bodyFont);

	await page.locator(".as-header-actions select").selectOption("dark");
	await expect(page.locator("html")).toHaveClass(/dark/);
	const darkBackground = await toolbar.evaluate(
		(element) => getComputedStyle(element).backgroundColor,
	);
	expect(darkBackground).not.toBe(lightBackground);
	await page.getByTestId("as-toolbar-ai").click();
	await expect(page.getByTestId("as-editor-ai")).toBeVisible();
	expect(
		await page
			.getByTestId("as-editor-ai")
			.evaluate((element) => getComputedStyle(element).fontFamily),
	).toBe(bodyFont);
});

test("mobile formatting toolbar wraps without clipping and the AI menu fits the viewport", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await newDraft(page);
	const toolbar = page.getByTestId("as-format-toolbar");
	await expect(toolbar).toBeVisible();
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBe(true);
	expect(
		await toolbar.evaluate(
			(element) => element.scrollWidth <= element.clientWidth,
		),
	).toBe(true);
	await page.getByTestId("as-toolbar-insert").click();
	const insertMenu = page.getByTestId("as-insert-menu");
	await expect(insertMenu).toBeVisible();
	const insertBox = await insertMenu.boundingBox();
	expect(insertBox?.x ?? -1).toBeGreaterThanOrEqual(0);
	expect((insertBox?.x ?? 0) + (insertBox?.width ?? 0)).toBeLessThanOrEqual(
		390,
	);
	expect((insertBox?.y ?? 0) + (insertBox?.height ?? 0)).toBeLessThanOrEqual(
		844,
	);
	await page.keyboard.press("Escape");
	await page.getByTestId("as-toolbar-ai").click();
	const menu = page.getByTestId("as-editor-ai");
	await expect(menu).toBeVisible();
	const box = await menu.boundingBox();
	expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
	expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
	expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(844);
	await page.getByTestId("as-toolbar-search").click();
	const searchPanel = page.getByTestId("as-toolbar-search-panel");
	await expect(searchPanel).toBeVisible();
	const searchBox = await searchPanel.boundingBox();
	expect(searchBox?.x ?? -1).toBeGreaterThanOrEqual(0);
	expect((searchBox?.x ?? 0) + (searchBox?.width ?? 0)).toBeLessThanOrEqual(
		390,
	);
	expect((searchBox?.y ?? 0) + (searchBox?.height ?? 0)).toBeLessThanOrEqual(
		844,
	);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBe(true);
});

test("transplanted toolbar exposes the complete Inkbloom syntax catalog", async ({
	page,
}) => {
	await newDraft(page);
	await page.getByTestId("as-toolbar-syntax-commands").click();
	const palette = page.getByTestId("as-toolbar-syntax-palette");
	await expect(palette).toBeVisible();
	await expect(palette.locator("section > button")).toHaveCount(SYNTAX_COUNT);
	await palette.getByLabel("搜索 Inkbloom 语法").fill("admonition");
	await expect(palette.locator("section > button")).not.toHaveCount(0);
	await palette.locator("section > button").first().click();
	await expect(page.getByTestId(EDITOR)).toContainText(":::tip");
});

test("mobile toolbar reaches the full command palette through More", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await newDraft(page);
	await page.getByTestId("as-toolbar-more").click();
	await expect(page.getByTestId("as-toolbar-more-menu")).toBeVisible();
	await page
		.getByRole("menuitem", { name: `全部语法（${SYNTAX_COUNT}）` })
		.click();
	await expect(page.getByTestId("as-toolbar-syntax-palette")).toBeVisible();
	await expect(
		page.locator(".as-cherry-palette-list section > button"),
	).toHaveCount(SYNTAX_COUNT);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBe(true);
});

test("search, code language, table actions and links edit raw Markdown", async ({
	page,
}) => {
	await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText(
		"# Enhanced toolbar\n\nAlpha beta Alpha.\n\n| A | B |\n| --- | --- |\n| 1 | 2 |",
	);
	await page.keyboard.press("ControlOrMeta+f");
	const search = page.getByTestId("as-toolbar-search-panel");
	await expect(search).toBeVisible();
	await search.getByLabel("查找", { exact: true }).fill("Alpha");
	await expect(search).toContainText("1 / 2");
	await search.getByLabel("替换为", { exact: true }).fill("Omega");
	await search.getByRole("button", { name: "全部替换" }).click();
	await expect(editor).not.toContainText("Alpha beta Alpha");
	await expect(editor).toContainText("Omega beta Omega");
	await search.getByRole("button", { name: "关闭" }).click();
	await expect(search).toHaveCount(0);

	await editor.click();
	await page.keyboard.press("ControlOrMeta+End");
	await page.getByTestId("as-toolbar-insert").click();
	await page.getByTestId("as-insert-code").click();
	await page.getByTestId("as-code-language-python").click();
	await expect(editor).toContainText("```python");

	await page.locator(".cm-line").filter({ hasText: "| A | B |" }).click();
	await page.getByTestId("as-toolbar-insert").click();
	await page.getByTestId("as-insert-table").click();
	await expect(page.getByTestId("as-table-add-row")).toBeVisible();
	await page.getByTestId("as-table-add-row").click();
	await page.getByTestId("as-table-add-column").click();
	await page.getByTestId("as-table-delete-row").click();
	await page.getByTestId("as-table-delete-column").click();
	await page.keyboard.press("Escape");

	await editor.click();
	await page.keyboard.press("ControlOrMeta+End");
	await page.keyboard.press("Enter");
	await page.keyboard.press("Enter");
	await page.keyboard.type("Link text");
	await page.keyboard.press("ControlOrMeta+Shift+ArrowLeft");
	await page.getByTestId("as-toolbar-insert").click();
	await page.getByTestId("as-insert-link").click();
	await expect(editor).toContainText("[text]()");
	await page.keyboard.type("https://example.com/docs");
	await expect(editor).toContainText("[text](https://example.com/docs)");

	await page.getByTestId("as-toolbar-insert").click();
	await expect(page.getByTestId("as-insert-image-properties")).toHaveCount(0);
});

test("pasted images open the media parameter card before inserting Markdown", async ({
	page,
}) => {
	let upload: Record<string, unknown> = {};
	await page.route(
		(url) => url.pathname === "/__studio/media/",
		(route) =>
			route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					targets: [
						{ id: "AlbumX", title: "Album X" },
						{ id: "Other", title: "Other" },
					],
					assets: [],
				}),
			}),
	);
	await page.route(
		(url) => url.pathname === "/__studio/media/assets/upload",
		async (route) => {
			upload = route.request().postDataJSON();
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					asset: {
						id: "clipboard-1",
						url: "/assets/uploads/image/clipboard.png",
						kind: "image",
						mime: "image/png",
						name: "clipboard.png",
						size: 4,
					},
				}),
			});
		},
	);
	await newDraft(page);
	const editor = page.getByTestId(EDITOR);
	await editor.click();
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.insertText(
		"# Upload test\n\n![existing](/images/albums/AlbumX/01.webp)",
	);
	await page.keyboard.press("ControlOrMeta+End");
	await editor.evaluate((element) => {
		const transfer = new DataTransfer();
		transfer.items.add(
			new File([new Uint8Array([137, 80, 78, 71])], "clipboard.png", {
				type: "image/png",
			}),
		);
		element.dispatchEvent(
			new ClipboardEvent("paste", {
				bubbles: true,
				cancelable: true,
				clipboardData: transfer,
			}),
		);
	});
	await expect(page.getByTestId("as-media-insert")).toBeVisible();
	await expect(page.getByTestId("as-media-source")).toHaveValue(
		"/assets/uploads/image/clipboard.png",
	);
	expect(upload.kind).toBe("image");
	expect(String(upload.dataUrl)).toMatch(/^data:image\/png;base64,/);
	await page.getByTestId("as-media-alt").fill("clipboard");
	await page.getByTestId("as-media-insert-confirm").click();
	await expect(editor).toContainText(
		"![clipboard](/assets/uploads/image/clipboard.png)",
	);
});

test("AI diff exposes the complete Markdown change set before replacing", async ({
	page,
}) => {
	await page.route("**/__studio/ai/", (route) =>
		route.fulfill({
			contentType: "text/event-stream",
			body: sseText(
				"# AI document title\n\nChanged original.\n\nTargetword revamped",
			),
		}),
	);
	await configuredEditorAI(page);
	await page.getByTestId("as-editor-ai-rewrite").click();
	await page.getByTestId("as-editor-ai-diff-tab").click();
	await expect(page.getByTestId("as-editor-ai-diff")).toContainText(
		"Changed original.",
	);
	await expect(page.getByTestId("as-editor-ai-diff")).toContainText(
		"Targetword revamped",
	);
	await page.getByTestId("as-editor-ai-replace").click();
	await expect(page.getByTestId(EDITOR)).toContainText("Changed original.");
	await expect(page.getByTestId(EDITOR)).toContainText("Targetword revamped");
});
