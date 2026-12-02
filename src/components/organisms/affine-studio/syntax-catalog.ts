/**
 * Authoring catalog, audited against the production parser rather than a fixed
 * family count. Extension forms are derived directly from the authoritative
 * manifest; documented variants and standard/MDX grammar are additional entries.
 * `supportedPreview` means the native renderer for the declared format has
 * rendered this example. MDX must go through Astro's actual MDX module compiler.
 */
import manifest from "@/plugins/markdown/manifest.json";

export type SyntaxCatalogSectionId =
	| "basic"
	| "gfm"
	| "inline"
	| "containers"
	| "code"
	| "media"
	| "files"
	| "html"
	| "mdx"
	| "metadata";
export interface SyntaxCatalogEntry {
	id: string;
	name: string;
	description: string;
	section: SyntaxCatalogSectionId;
	/** Verbatim source to insert and send through Shirone's native processor. */
	source: string;
	example: string;
	format: "markdown" | "mdx";
	previewRenderer?: "markdown" | "mdx" | "metadata";
	manifestId: string | null;
	manifestFormIndex?: number;
	pattern?: string;
	supportedPreview: boolean;
	previewNotes?: string;
	previewNetwork: "none" | "local-media" | "on-activation" | "automatic-remote";
	implementation: readonly string[];
}

export interface SyntaxCatalogSectionWithEntries {
	id: SyntaxCatalogSectionId;
	name: string;
	description: string;
	entries: readonly SyntaxCatalogEntry[];
}

export interface SyntaxCatalogSummary {
	manifestFamilies: number;
	manifestForms: number;
	entries: number;
	previewableEntries: number;
	mdxEntries: number;
}

export const syntaxCatalogSections: readonly {
	id: SyntaxCatalogSectionId;
	name: string;
	description: string;
}[] = [
	{
		id: "basic",
		name: "Markdown basics",
		description: "CommonMark structure, lists, links, images, and emphasis.",
	},
	{
		id: "gfm",
		name: "GitHub Flavored Markdown",
		description:
			"Astro's enabled GFM extensions, footnotes, and smart punctuation.",
	},
	{
		id: "inline",
		name: "Inline enhancements & math",
		description:
			"Shirone annotations, abbreviations, markers, spoilers, and KaTeX.",
	},
	{
		id: "containers",
		name: "Containers & navigation",
		description: "Admonitions, disclosures, option groups, steps, and fields.",
	},
	{
		id: "code",
		name: "Code & diagrams",
		description: "Expressive Code metadata and Mermaid diagrams.",
	},
	{
		id: "media",
		name: "Images, audio & video",
		description:
			"Native media, image presentation, provider facades, and repository cards.",
	},
	{
		id: "files",
		name: "Trees & includes",
		description:
			"File and code trees, local includes, line ranges, and regions.",
	},
	{
		id: "html",
		name: "HTML",
		description: "Raw semantic HTML handled by the native Markdown pipeline.",
	},
	{
		id: "mdx",
		name: "MDX & components",
		description:
			"Requires Astro's MDX compiler; the Markdown preview cannot evaluate these forms.",
	},
	{
		id: "metadata",
		name: "Document metadata",
		description:
			"Frontmatter belongs to the content collection, outside body Markdown rendering.",
	},
];

type EntryInput = Omit<
	SyntaxCatalogEntry,
	| "example"
	| "format"
	| "manifestId"
	| "supportedPreview"
	| "previewNetwork"
	| "implementation"
> &
	Partial<
		Pick<
			SyntaxCatalogEntry,
			| "format"
			| "manifestId"
			| "supportedPreview"
			| "previewNetwork"
			| "implementation"
		>
	>;
function entry(input: EntryInput): SyntaxCatalogEntry {
	return {
		format: "markdown",
		manifestId: null,
		supportedPreview: true,
		previewNetwork: "none",
		implementation: ["src/utils/markdown-processor.mjs"],
		...input,
		example: input.source,
	};
}
const sectionByManifestCategory: Readonly<
	Record<string, SyntaxCatalogSectionId>
> = {
	container: "containers",
	"leaf-directive": "media",
	fence: "code",
	"fence-meta": "code",
	"text-directive": "inline",
	"inline-extension": "inline",
};

/**
 * Manifest metadata owns the authoring-group override. Existing families use
 * that escape hatch only where syntax category and Studio information
 * architecture disagree (for example, a container that is really media).
 * A newly registered family needs no catalog change: its parser category picks
 * the closest existing group until upstream supplies an explicit override.
 */
function extensionSection(id: string): SyntaxCatalogSectionId {
	const syntax = manifest.syntaxes.find((candidate) => candidate.id === id) as
		| {
				category?: string;
				studioSection?: string;
		  }
		| undefined;
	const explicit = syntax?.studioSection;
	if (
		explicit &&
		syntaxCatalogSections.some((section) => section.id === explicit)
	)
		return explicit as SyntaxCatalogSectionId;
	if (syntax?.category && sectionByManifestCategory[syntax.category])
		return sectionByManifestCategory[syntax.category];
	return "inline";
}
const annotationExample =
	"Astro renders islands [+islands].\n\n[+islands]:\n  Interactive components surrounded by server-rendered HTML.";
const imageOne = "/images/albums/AcgExample/07.webp";
const imageTwo = "/images/albums/AcgExample/08.webp";
function runnableManifestExample(
	id: string,
	example: string,
	index: number,
): string {
	if (id === "fields") return example.replace(/\\n/g, "\n");
	if (id === "content-annotation") return annotationExample;
	if (id === "include")
		return [
			"<!-- @include: src/content/snippets/include-example.md -->",
			"<!-- @include: src/content/snippets/include-example.md{1-4} -->",
			"<!-- @include: src/content/snippets/include-example.md#public-api -->",
		][index];
	if (id === "image-grid")
		return `:::grid{columns="2" aspect="16/9" fit="cover"}\n![First local image](${imageOne})\n![Second local image](${imageTwo})\n:::`;
	if (id === "image-presentation")
		return `![Local image w-60%](${imageOne} "A local image caption")`;
	return example;
}

/** Every authoritative family and every declared form is represented, including
 * forms sharing a renderer. Never replace this with one entry per family. */
export const manifestSyntaxEntries: SyntaxCatalogEntry[] =
	manifest.syntaxes.flatMap((syntax) =>
		syntax.forms.map((form, index) =>
			entry({
				id: `manifest:${syntax.id}:${index}`,
				name: `${syntax.name} · ${form.kind}${syntax.forms.length > 1 ? ` ${index + 1}` : ""}`,
				description: syntax.summary,
				section: extensionSection(syntax.id),
				manifestId: syntax.id,
				manifestFormIndex: index,
				pattern: form.pattern,
				source: runnableManifestExample(syntax.id, form.example, index),
				implementation: syntax.implementation,
				previewNetwork:
					syntax.id === "github-card"
						? "automatic-remote"
						: ["acfun", "bilibili", "youtube"].includes(syntax.id)
							? "on-activation"
							: [
										"audio-reader",
										"artplayer",
										"image-grid",
										"image-presentation",
									].includes(syntax.id)
								? "local-media"
								: "none",
				previewNotes:
					syntax.id === "include" || syntax.id === "code-tree"
						? "The renderer needs a valid, repository-confined source-file context for local reads."
						: syntax.id === "github-card"
							? "The SSR repository link is real; native enhancement requests GitHub metadata. A gallery may show the SSR link without initializing that optional runtime."
							: ["acfun", "bilibili", "youtube"].includes(syntax.id)
								? "A real SSR facade renders with no provider request by default; activation loads the provider. Do not set preload=auto for an offline gallery."
								: undefined,
			}),
		),
	);

const basic: SyntaxCatalogEntry[] = [
	...[1, 2, 3, 4, 5, 6].map((level) =>
		entry({
			id: `basic:heading-${level}`,
			name: `Heading ${level}`,
			description: "ATX heading with native heading anchors.",
			section: "basic",
			source: `${"#".repeat(level)} Heading ${level}`,
		}),
	),
	entry({
		id: "basic:setext-heading",
		name: "Setext headings",
		description: "Alternate level-one and level-two headings.",
		section: "basic",
		source: "Heading one\n===========\n\nHeading two\n-----------",
	}),
	entry({
		id: "basic:paragraph",
		name: "Paragraphs & soft breaks",
		description:
			"Blank lines separate paragraphs; a single newline is a soft break.",
		section: "basic",
		source: "A paragraph of text.\nA soft line break.\n\nA second paragraph.",
	}),
	entry({
		id: "basic:hard-break-spaces",
		name: "Hard break · spaces",
		description: "Two trailing spaces create a line break.",
		section: "basic",
		source: "First line.  \nSecond line.",
	}),
	entry({
		id: "basic:hard-break-escape",
		name: "Hard break · backslash",
		description: "A backslash before a newline creates a line break.",
		section: "basic",
		source: "First line.\\\nSecond line.",
	}),
	entry({
		id: "basic:italic-star",
		name: "Italic · asterisks",
		description: "Inline emphasis.",
		section: "basic",
		source: "A phrase with *emphasis*.",
	}),
	entry({
		id: "basic:italic-underscore",
		name: "Italic · underscores",
		description: "Alternate inline emphasis delimiter.",
		section: "basic",
		source: "A phrase with _emphasis_.",
	}),
	entry({
		id: "basic:bold-star",
		name: "Bold · asterisks",
		description: "Strong inline emphasis.",
		section: "basic",
		source: "A **strong statement**.",
	}),
	entry({
		id: "basic:bold-underscore",
		name: "Bold · underscores",
		description: "Alternate strong delimiter.",
		section: "basic",
		source: "A __strong statement__.",
	}),
	entry({
		id: "basic:nested-emphasis",
		name: "Combined emphasis",
		description: "Strong and emphasis can nest.",
		section: "basic",
		source: "***Strong emphasis*** and **bold with _italic_ inside**.",
	}),
	entry({
		id: "basic:inline-code",
		name: "Inline code",
		description: "Backticks preserve literal source.",
		section: "basic",
		source: "Use `pnpm.cmd dev` to start the site.",
	}),
	entry({
		id: "basic:inline-code-delimiter",
		name: "Inline code containing backticks",
		description: "A longer delimiter permits literal backticks.",
		section: "basic",
		source: "Write `` `literal backticks` `` in prose.",
	}),
	entry({
		id: "basic:blockquote",
		name: "Blockquote",
		description: "Quoted paragraphs can contain other Markdown blocks.",
		section: "basic",
		source: "> A quoted paragraph.\n>\n> **Formatting** works inside quotes.",
	}),
	entry({
		id: "basic:nested-quote",
		name: "Nested blockquote",
		description: "Nested quote markers.",
		section: "basic",
		source: "> A quotation.\n>\n> > A quotation inside it.",
	}),
	...["-", "*", "+"].map((marker, index) =>
		entry({
			id: `basic:unordered-${index}`,
			name: `Unordered list · ${marker}`,
			description: "Three equivalent CommonMark bullet delimiters.",
			section: "basic",
			source: `${marker} First item\n${marker} Second item\n${marker} Third item`,
		}),
	),
	entry({
		id: "basic:ordered-list",
		name: "Ordered list",
		description: "Numbered items with an optional starting number.",
		section: "basic",
		source: "3. First item\n4. Second item\n5. Third item",
	}),
	entry({
		id: "basic:ordered-parenthesis",
		name: "Ordered list · parenthesis",
		description: "CommonMark also accepts a closing parenthesis delimiter.",
		section: "basic",
		source: "1) First item\n2) Second item",
	}),
	entry({
		id: "basic:nested-list",
		name: "Nested lists",
		description: "Indent child lists under the parent item's text.",
		section: "basic",
		source:
			"- Parent\n  - Child\n    1. Numbered child\n    2. Another child\n- Second parent",
	}),
	entry({
		id: "basic:loose-list",
		name: "List with block content",
		description: "A list item can contain paragraphs, quotes, and code.",
		section: "basic",
		source:
			"- First item\n\n  A second paragraph in the item.\n\n  > A quotation.\n\n- Second item",
	}),
	...["---", "***", "___"].map((marker, index) =>
		entry({
			id: `basic:thematic-${index}`,
			name: `Thematic break · ${marker}`,
			description: "A block separator with three or more matching markers.",
			section: "basic",
			source: `First section.\n\n${marker}\n\nSecond section.`,
		}),
	),
	entry({
		id: "basic:link",
		name: "Inline link",
		description: "Link text, URL, and optional title.",
		section: "basic",
		source: '[Shirone documentation](/about/ "About this site")',
	}),
	entry({
		id: "basic:reference-link",
		name: "Reference link",
		description: "A separate definition supplies the destination.",
		section: "basic",
		source:
			'Read the [documentation][docs].\n\n[docs]: /about/ "Documentation"',
	}),
	entry({
		id: "basic:collapsed-link",
		name: "Collapsed reference link",
		description: "An empty second label uses the link text as the reference.",
		section: "basic",
		source: "Read [documentation][].\n\n[documentation]: /about/",
	}),
	entry({
		id: "basic:shortcut-link",
		name: "Shortcut reference link",
		description: "A defined label can be used directly.",
		section: "basic",
		source: "Read [documentation].\n\n[documentation]: /about/",
	}),
	entry({
		id: "basic:image",
		name: "Image",
		description: "A real local image with descriptive alternative text.",
		section: "basic",
		source: `![Local album photograph](${imageOne})`,
		previewNetwork: "local-media",
	}),
	entry({
		id: "basic:reference-image",
		name: "Reference image",
		description: "An image URL supplied by a reference definition.",
		section: "basic",
		source: `![Local photograph][photo]\n\n[photo]: ${imageTwo}`,
		previewNetwork: "local-media",
	}),
	entry({
		id: "basic:linked-image",
		name: "Linked image",
		description: "An image wrapped in a link.",
		section: "basic",
		source: `[![Local photograph](${imageOne})](/albums/)`,
		previewNetwork: "local-media",
	}),
	entry({
		id: "basic:fenced-code",
		name: "Fenced code",
		description: "Backtick fences with an optional language.",
		section: "basic",
		source: "```ts\nconst message: string = 'Hello, Shirone';\n```",
	}),
	entry({
		id: "basic:tilde-fence",
		name: "Tilde code fence",
		description: "Tildes are an alternate fenced-code delimiter.",
		section: "basic",
		source: "~~~js\nconsole.log('Hello');\n~~~",
	}),
	entry({
		id: "basic:indented-code",
		name: "Indented code",
		description: "Four spaces create a literal code block.",
		section: "basic",
		source: "    const message = 'Hello';\n    console.log(message);",
	}),
	entry({
		id: "basic:escaping",
		name: "Escaped punctuation",
		description: "Backslash escapes keep Markdown punctuation literal.",
		section: "basic",
		source: "\\*Not emphasis\\* and \\[not a link\\].",
	}),
	entry({
		id: "basic:entities",
		name: "Character references",
		description: "Named and numeric HTML character references.",
		section: "basic",
		source: "Copyright &copy; · ampersand &amp; · Unicode &#x2665;.",
	}),
];

const gfm: SyntaxCatalogEntry[] = [
	entry({
		id: "gfm:table",
		name: "Table",
		description:
			"GFM table with a header and divider row; Shirone adds responsive scrolling.",
		section: "gfm",
		source:
			"| Name | Value |\n| --- | --- |\n| Theme | Shirone |\n| Rendering | Native |",
	}),
	entry({
		id: "gfm:table-alignment",
		name: "Aligned table",
		description: "Colons select left, center, or right alignment.",
		section: "gfm",
		source:
			"| Left | Center | Right |\n| :--- | :---: | ---: |\n| Alpha | Beta | 42 |\n| Pipe | `a\\|b` | 7 |",
	}),
	entry({
		id: "gfm:task-list",
		name: "Task list",
		description: "Checked and unchecked GFM task items.",
		section: "gfm",
		source:
			"- [x] Read the source\n- [ ] Write a draft\n  - [ ] Review the preview",
	}),
	entry({
		id: "gfm:strikethrough",
		name: "Strikethrough",
		description: "Two tildes mark deleted text.",
		section: "gfm",
		source: "The ~~old wording~~ has been revised.",
	}),
	entry({
		id: "gfm:angle-autolink",
		name: "Angle autolink",
		description: "CommonMark URL and email autolinks.",
		section: "gfm",
		source: "<https://example.com> and <writer@example.com>",
	}),
	entry({
		id: "gfm:literal-autolink",
		name: "Automatic URL link",
		description:
			"GFM recognizes bare URLs, www addresses, and email addresses.",
		section: "gfm",
		source: "https://example.com · www.example.com · writer@example.com",
	}),
	entry({
		id: "gfm:footnote",
		name: "Footnote",
		description: "Reference and definition produce accessible footnotes.",
		section: "gfm",
		source:
			"A statement with a footnote[^note].\n\n[^note]: Supporting information for the statement.",
	}),
	entry({
		id: "gfm:footnote-block",
		name: "Multi-block footnote",
		description: "Indented paragraphs and lists can extend a footnote.",
		section: "gfm",
		source:
			"A longer explanation[^long].\n\n[^long]: First paragraph.\n\n    Second paragraph.\n\n    - A supporting item.",
	}),
	entry({
		id: "gfm:smart-punctuation",
		name: "Smart punctuation",
		description:
			"Astro's default remark-smartypants transforms quotes, dashes, and ellipses.",
		section: "gfm",
		source: '"A quoted phrase" -- a pause --- and an ellipsis...',
	}),
];

function variant(
	manifestId: string,
	id: string,
	name: string,
	source: string,
	notes?: string,
): SyntaxCatalogEntry {
	const owner = manifest.syntaxes.find((syntax) => syntax.id === manifestId);
	return entry({
		id: `variant:${manifestId}:${id}`,
		name,
		description: notes ?? owner?.summary ?? name,
		section: extensionSection(manifestId),
		source,
		manifestId,
		implementation: owner?.implementation ?? [],
		previewNetwork: [
			"image-grid",
			"image-presentation",
			"audio-reader",
			"artplayer",
		].includes(manifestId)
			? "local-media"
			: ["acfun", "bilibili", "youtube"].includes(manifestId)
				? "on-activation"
				: "none",
	});
}
const extensionVariants: SyntaxCatalogEntry[] = [
	...[
		"note",
		"info",
		"tip",
		"important",
		"warning",
		"caution",
		"details",
	].flatMap((type) => [
		variant(
			"admonition",
			`${type}-label`,
			`${type} · bracket title`,
			`:::${type}[A useful ${type}]\nA **formatted** message.\n:::`,
		),
		variant(
			"admonition",
			`${type}-spaced`,
			`${type} · spaced title`,
			`::: ${type} A useful ${type}\nA **formatted** message.\n:::`,
		),
		variant(
			"admonition",
			`${type}-attributes`,
			`${type} · title attribute`,
			`:::${type}{title="A useful ${type}"}\nA message with an explicit title attribute.\n:::`,
		),
	]),
	...["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"].map((type) =>
		variant(
			"admonition",
			`alert-${type.toLowerCase()}`,
			`GitHub alert · ${type}`,
			`> [!${type}]\n> A formatted **alert** message.`,
		),
	),
	...["primary", "secondary", "tertiary", "error", "tip"].map((color) =>
		variant(
			"marker",
			color,
			`Marker · ${color}`,
			`A ==highlighted phrase=={.${color}} in a sentence.`,
		),
	),
	variant(
		"content-annotation",
		"multiple",
		"Annotation · multiple definitions",
		"A word with context [+context].\n\n[+context]: First annotation.\n\n[+context]: Second annotation on the same term.",
	),
	variant(
		"collapse-panels",
		"plain",
		"Disclosure · independent panels",
		"::: collapse\n- First panel\n\n  First panel body.\n\n- Second panel\n\n  Second panel body.\n:::",
	),
	variant(
		"collapse-panels",
		"expanded",
		"Disclosure · expand all",
		"::: collapse expand\n- First panel\n\n  Expanded body.\n\n- Second panel\n\n  Another expanded body.\n:::",
	),
	variant(
		"collapse-panels",
		"item-state",
		"Disclosure · explicit item state",
		"::: collapse accordion\n- :- Starts closed\n\n  First body.\n\n- :+ Starts open\n\n  Second body.\n:::",
	),
	variant(
		"option-groups",
		"unsynced",
		"Tabs · independent group",
		"::: tabs\n\n@tab First\n\nFirst body.\n\n@tab:active Second\n\nSecond body.\n\n:::",
	),
	variant(
		"option-groups",
		"sync",
		"Tabs · synchronized groups",
		"::: tabs#platform\n\n@tab Linux#linux\n\nLinux instructions.\n\n@tab Windows#windows\n\nWindows instructions.\n\n:::\n\n::: tabs#platform\n\n@tab Linux#linux\n\nLinux commands.\n\n@tab Windows#windows\n\nWindows commands.\n\n:::",
	),
	variant(
		"steps",
		"start",
		"Steps · custom start",
		":::steps{title=" +
			'"Continue deployment" start=3}\n3. Review configuration\n4. Start the preview\n:::',
	),
	variant(
		"fields",
		"required",
		"Field · required with default",
		":::: field-group\n\n::: field title\n@type string\n@required\n@default Shirone\n\nThe site title.\n:::\n\n::::",
	),
	variant(
		"fields",
		"deprecated",
		"Field · deprecated",
		":::: field-group\n\n::: field oldOption\n@type boolean\n@deprecated\n\nUse the current option instead.\n:::\n\n::::",
	),
	variant(
		"file-tree",
		"markers",
		"File tree · diff, comment, emphasis",
		":::file-tree{title=" +
			'"Source files" icon="colored"}\n- src\n  - components/\n    - ++ New.svelte # added\n    - -- Old.svelte # removed\n  - **index.ts** # important\n:::',
	),
	variant(
		"file-tree",
		"ascii",
		"File tree · ASCII branches",
		"```file-tree title=" +
			'"Build output" icon="simple"\ndist\n|-- index.html\n`-- assets\n    `-- app.js\n```',
	),
	variant(
		"code-tree",
		"multi-file",
		"Code tree · multiple files",
		':::code-tree{title="Two files" entry="src/main.ts" height="320px" icon="simple"}\n```ts title="src/main.ts"\nexport const ready = true;\n```\n\n```json title="package.json"\n{"name":"shirone-example"}\n```\n:::',
	),
	variant(
		"include",
		"range-open-end",
		"Include · from line to end",
		"<!-- @include: src/content/snippets/include-example.md{5-} -->",
	),
	variant(
		"include",
		"range-open-start",
		"Include · beginning through line",
		"<!-- @include: src/content/snippets/include-example.md{-4} -->",
	),
	variant(
		"image-presentation",
		"width-only",
		"Image · width only",
		`![Local image w-50%](${imageOne})`,
	),
	variant(
		"image-presentation",
		"caption-only",
		"Image · caption only",
		`![Local image](${imageTwo} "Caption without a width token")`,
	),
	variant(
		"image-grid",
		"contain",
		"Image grid · contain",
		`:::grid{columns="2" aspect="1/1" fit="contain"}\n![First image](${imageOne})\n![Second image](${imageTwo})\n:::`,
	),
	...[1, 2, 3, 4, 5, 6].map((columns) =>
		variant(
			"image-grid",
			`columns-${columns}`,
			`Image grid · ${columns} columns`,
			`:::grid{columns="${columns}" aspect="16/10" fit="cover"}\n![First image](${imageOne})\n![Second image](${imageTwo})\n:::`,
		),
	),
	variant(
		"audio-reader",
		"local",
		"Audio reader · local recording",
		':audio-reader[Local recording]{src="/assets/music/url/cl.mp3"}',
	),
	variant(
		"bilibili",
		"part",
		"Bilibili · selected part",
		'::bilibili{bvid="BV1fK4y1s7Qf" title="Bilibili part two" p=2 preload="none"}',
	),
	variant(
		"youtube",
		"facade",
		"YouTube · offline facade",
		'::youtube{id="5gIf0_xpFPI" title="YouTube video" preload="none"}',
	),
	variant(
		"acfun",
		"facade",
		"AcFun · offline facade",
		'::acfun{acid="ac48649632" title="AcFun video" preload="none"}',
	),
	variant(
		"artplayer",
		"native",
		"Native video · no preload",
		'::artplayer{src="/videos/example.mp4" title="Local video source" preload="none"}',
		"A real native video element with no initial media fetch. The example URL is a placeholder until the author supplies a local video; no playable file is claimed.",
	),
	...["code", "terminal", "none", "auto"].map((frame) =>
		variant(
			"expressive-code",
			`frame-${frame}`,
			`Code frame · ${frame}`,
			`\`\`\`sh frame="${frame}" title="Example"\nprintf 'Hello\\n'\n\`\`\``,
		),
	),
	variant(
		"expressive-code",
		"line-markers",
		"Code · line/range highlights",
		"```js {1,3-4}\nconst first = 1;\nconst second = 2;\nconst third = 3;\nconst fourth = 4;\n```",
	),
	variant(
		"expressive-code",
		"insert-delete",
		"Code · insertion/deletion markers",
		"```js del={1} ins={2} mark={3}\nconst value = false;\nconst value = true;\nconsole.log(value);\n```",
	),
	variant(
		"expressive-code",
		"labels",
		"Code · labelled line markers",
		'```js {"Review this":1} ins={"Added":2}\nconst value = 1;\nconsole.log(value);\n```',
	),
	variant(
		"expressive-code",
		"text-marker",
		"Code · text highlights",
		'```js "message" ins="Hello" del="Goodbye"\nconst message = "Hello";\n// Goodbye\n```',
	),
	variant(
		"expressive-code",
		"regex-marker",
		"Code · regular-expression highlights",
		'```ts /ye[sp]/\nconsole.log("yes, yep");\n```',
	),
	variant(
		"expressive-code",
		"diff",
		"Code · diff markers",
		'```diff lang="js"\n- const value = false;\n+ const value = true;\n```',
	),
	variant(
		"expressive-code",
		"wrap",
		"Code · wrap and indentation",
		'```js wrap=true preserveIndent=false\nfunction example() {\n  console.log("This is a longer line that demonstrates native Expressive Code wrapping and indentation.");\n}\n```',
	),
	variant(
		"expressive-code",
		"line-numbers",
		"Code · numbered lines",
		"```ts showLineNumbers startLineNumber=12\nconst first = 1;\nconst second = 2;\n```",
	),
	variant(
		"expressive-code",
		"collapse",
		"Code · collapsible lines",
		"```ts collapse={2-4} showLineNumbers\n// visible\nconst first = 1;\nconst second = 2;\nconst third = 3;\n// visible\n```",
	),
	variant(
		"expressive-code",
		"filename-comment",
		"Code · filename comment",
		'```js\n// src/example.js\nconsole.log("A code frame title inferred from a filename comment.");\n```',
	),
	variant(
		"expressive-code",
		"ansi",
		"Code · ANSI formatting",
		"```ansi\n\u001b[31mRed text\u001b[0m\n\u001b[1mBold text\u001b[0m\n```",
	),
];

const html: SyntaxCatalogEntry[] = [
	entry({
		id: "html:details",
		name: "HTML disclosure",
		description:
			"Native HTML details/summary; Markdown inside raw HTML follows CommonMark block rules.",
		section: "html",
		source:
			"<details>\n<summary>More information</summary>\n\nA **Markdown** paragraph separated by blank lines.\n\n</details>",
	}),
	entry({
		id: "html:semantic-inline",
		name: "Inline HTML",
		description: "Native keyboard, subscript, superscript, and mark semantics.",
		section: "html",
		source:
			"Press <kbd>Ctrl</kbd> + <kbd>S</kbd>. H<sub>2</sub>O and x<sup>2</sup>. <mark>Marked text</mark>.",
	}),
	entry({
		id: "html:block",
		name: "HTML block",
		description:
			"Raw semantic HTML is parsed by rehype-raw in Astro's Markdown renderer.",
		section: "html",
		source:
			'<section aria-label="Example">\n<p>A native <strong>HTML</strong> paragraph.</p>\n</section>',
	}),
	entry({
		id: "html:comment",
		name: "HTML comment",
		description:
			"A plain comment is preserved as invisible HTML; include comments are a separate registered feature.",
		section: "html",
		source:
			"Visible content.\n\n<!-- An author comment. -->\n\nMore visible content.",
	}),
	entry({
		id: "html:audio",
		name: "Native HTML audio",
		description:
			"An authored audio element using the existing local recording; no preload.",
		section: "html",
		source:
			'<audio controls preload="none" src="/assets/music/url/cl.mp3">Local recording</audio>',
		previewNetwork: "local-media",
	}),
	entry({
		id: "html:video",
		name: "Native HTML video",
		description:
			"Native controls render without claiming the placeholder file exists.",
		section: "html",
		source:
			'<video controls preload="none" aria-label="Video example" src="/videos/example.mp4"></video>',
		previewNotes:
			"The shell/controls are supported; provide a real source to play video.",
		previewNetwork: "local-media",
	}),
];

const mdx: SyntaxCatalogEntry[] = [
	[
		"imports",
		"Component imports",
		'import Card from "@components/atoms/display/Card.svelte";\n\n<Card variant="outlined">A Shirone card.</Card>',
	],
	[
		"exports",
		"Exported data",
		'export const topic = "Shirone";\n\nThe current topic is {topic}.',
	],
	["expression", "Inline JavaScript expression", "Two plus two is {2 + 2}."],
	[
		"jsx-block",
		"JSX block",
		'<div class="example">A JSX element in MDX.</div>',
	],
	["fragment", "JSX fragment", "<>\n\nA paragraph inside a fragment.\n\n</>"],
	[
		"map",
		"JSX list mapping",
		'export const items = ["Writing", "Notes"];\n\n<ul>{items.map(item => <li key={item}>{item}</li>)}</ul>',
	],
	[
		"conditional",
		"JSX conditional rendering",
		"export const showNote = true;\n\n{showNote ? <p>A visible note.</p> : null}",
	],
	[
		"component-props",
		"Shirone component props",
		'import Badge from "@components/atoms/display/Badge.svelte";\n\n<Badge content="3" />',
	],
	[
		"client-visible",
		"Svelte island · visible",
		'import Switch from "@components/atoms/selection/Switch.svelte";\n\n<Switch client:visible label="Example switch" checked={true} />',
	],
	[
		"client-load",
		"Svelte island · load",
		'import Button from "@components/atoms/action/Button.svelte";\n\n<Button client:load variant="tonal">A hydrated button</Button>',
	],
	[
		"client-idle",
		"Svelte island · idle",
		'import Button from "@components/atoms/action/Button.svelte";\n\n<Button client:idle variant="tonal">Hydrate when idle</Button>',
	],
	[
		"client-media",
		"Svelte island · media query",
		'import Switch from "@components/atoms/selection/Switch.svelte";\n\n<Switch client:media="(min-width: 768px)" label="Desktop switch" />',
	],
	[
		"client-only",
		"Svelte island · client only",
		'import Button from "@components/atoms/action/Button.svelte";\n\n<Button client:only="svelte" variant="tonal">Client-only example</Button>',
	],
	[
		"jsx-comment",
		"MDX expression comment",
		"{/* An MDX comment is a JavaScript expression, not an HTML comment. */}\n\nVisible content.",
	],
	[
		"spread-props",
		"JSX spread props",
		'import Card from "@components/atoms/display/Card.svelte";\n\nexport const cardProps = { variant: "outlined" };\n\n<Card {...cardProps}>Props from module data.</Card>',
	],
	[
		"named-import",
		"ESM named import",
		'import { siteConfig } from "@/config/siteConfig";\n\nThe site title is {siteConfig.title}.',
	],
	[
		"image-import",
		"Imported local asset",
		'import avatar from "@assets/images/demo-avatar.webp";\n\n<img src={avatar.src} alt="A local avatar" width={avatar.width} height={avatar.height} />',
	],
	[
		"astro-component",
		"Astro component import",
		'import PageHeader from "@components/atoms/display/PageHeader.astro";\n\n<PageHeader title="A composed page" />',
	],
].map(([id, name, source]) => {
	const needsHydration = id.startsWith("client-");
	return entry({
		id: `mdx:${id}`,
		name,
		description:
			"Compiled by the site's native Astro MDX integration, with real imports and expressions.",
		section: "mdx",
		source,
		format: "mdx",
		previewRenderer: "mdx",
		supportedPreview: true,
		previewNotes: needsHydration
			? "This native Astro island has been verified to hydrate its exact Svelte component and import its component CSS. The media-query example activates at desktop widths, matching its authored condition."
			: "This source is compiled as a native virtual MDX module, then rendered through Astro with the site's actual components and style pipeline.",
		implementation: [
			"src/config/integrationsConfig.ts",
			"src/integration/index.ts",
			"src/integration/studio-mdx.ts",
			"src/content/posts/mdx-showcase.mdx",
		],
	});
});

const metadata = [
	entry({
		id: "metadata:frontmatter",
		name: "Post frontmatter",
		description:
			"Collection metadata is parsed by Astro/YAML before body rendering; this is not an ordinary body extension.",
		section: "metadata",
		source:
			"---\ntitle: A new post\npublished: 2026-11-29\ndescription: A short description\ntags: [Writing, Notes]\ncategory: Journal\ndraft: true\n---\n\nPost body.",
		previewRenderer: "metadata",
		supportedPreview: true,
		previewNotes:
			"The native endpoint parses frontmatter separately, uses its title, and renders only the body through the site pipeline. It does not write a post or alter the repository.",
		implementation: ["src/content.config.ts", "src/integration/collections.ts"],
	}),
];

export const syntaxCatalog: readonly SyntaxCatalogEntry[] = [
	...basic,
	...gfm,
	...manifestSyntaxEntries,
	...extensionVariants,
	...html,
	...mdx,
	...metadata,
];
export const syntaxSections: readonly SyntaxCatalogSectionWithEntries[] =
	syntaxCatalogSections.map((section) => ({
		...section,
		entries: syntaxCatalog.filter((item) => item.section === section.id),
	}));
export const syntaxCatalogSummary: SyntaxCatalogSummary = {
	manifestFamilies: manifest.syntaxes.length,
	manifestForms: manifest.syntaxes.reduce(
		(count, syntax) => count + syntax.forms.length,
		0,
	),
	entries: syntaxCatalog.length,
	previewableEntries: syntaxCatalog.filter((item) => item.supportedPreview)
		.length,
	mdxEntries: syntaxCatalog.filter((item) => item.format === "mdx").length,
};

/** Executable coverage guard. It detects a newly added manifest form even when
 * an existing family gains forms, and verifies runnable gallery source exists. */
export function assertSyntaxCatalogCoverage(): SyntaxCatalogSummary {
	const ids = new Set<string>();
	for (const item of syntaxCatalog) {
		if (ids.has(item.id))
			throw new Error(`Duplicate syntax catalog id: ${item.id}`);
		ids.add(item.id);
		if (!item.source.trim() || item.example !== item.source)
			throw new Error(`Missing example: ${item.id}`);
		if (
			item.format === "mdx" &&
			item.supportedPreview &&
			item.previewRenderer !== "mdx"
		)
			throw new Error(`MDX must use its native compiler: ${item.id}`);
		if (
			item.section === "metadata" &&
			item.supportedPreview &&
			item.previewRenderer !== "metadata"
		)
			throw new Error(`Frontmatter must use the metadata parser: ${item.id}`);
	}
	for (const syntax of manifest.syntaxes)
		for (let index = 0; index < syntax.forms.length; index++) {
			if (
				!syntaxCatalog.some(
					(item) =>
						item.manifestId === syntax.id && item.manifestFormIndex === index,
				)
			)
				throw new Error(`Missing manifest form: ${syntax.id}[${index}]`);
		}
	return syntaxCatalogSummary;
}

export default syntaxCatalog;
