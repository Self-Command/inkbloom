# Inkbloom authoring syntax audit

Audit snapshot: 2026-11-29. The catalog reads `src/plugins/markdown/manifest.json` directly; the counts below are a measured snapshot, not a second fixed registry. New manifest families **and new forms in an existing family** automatically appear in the catalog.

## Measured scope

The production manifest currently contains **23 extension families and 34 declared input forms**. Those are different quantities. A single family can accept several syntactic forms and many parameter variants.

`src/components/organisms/affine-studio/syntax-catalog.ts` expands the snapshot into **183 examples**:

| Catalog source | Examples | Current native body preview |
| --- | ---: | --- |
| CommonMark basics, including delimiter variants | 41 | Yes |
| GFM, footnotes and smart punctuation | 9 | Yes |
| Every manifest `forms[]` entry | 34 | Yes, with complete runnable examples |
| Additional implemented/documented extension variants | 74 | Yes |
| Native HTML examples | 6 | Yes |
| MDX language/component/island forms | 18 | **Yes through the native Astro MDX compiler, including verified Svelte hydration** |
| Frontmatter | 1 | **Yes through the distinct metadata parser; YAML is separated from the body** |
| **Total** | **183** | **All 183 native previews enabled** |

This is coverage of language entry points and documented options, not a claim to enumerate every possible nested Markdown document, JavaScript expression, Mermaid language, CSS length, video ID, or component prop combination. Expressions and prop values have unbounded combinations.

## Production sources inspected

- `src/plugins/markdown/manifest.json`: registered family, form, option, runtime, stylesheet and implementation contracts.
- `src/utils/markdown-processor.mjs`: the actual shared remark/rehype chain and custom directive renderer map.
- `src/utils/markdown-extensions.mjs`: project plugin-script extension points. Arbitrary user plugins can add syntax beyond the theme's static manifest; no metadata for those unknown inputs is invented here.
- `src/config/integrationsConfig.ts`: Expressive Code options and `mdxOptions`.
- `src/integration/index.ts`: actual Svelte, Expressive Code and `@astrojs/mdx` registration and component/config overlay handling.
- `src/components/content/Markdown.astro`: site typography, runtime and stylesheet boundary.
- `src/utils/studio-preview.ts`, `src/integration/studio-preview.ts`, `src/pages/studio/preview/`: the native body-preview adapter and document template.
- `src/utils/markdown-runtime.ts`: runtime selectors and conditional feature initialization.
- `docs/markdown-extensions.md`, `docs/markdown-plugin-order.md`, `docs/markdown-on-demand-loading.md`, `docs/markdown-syntax-manifest.md`: behavior and lifecycle contracts.
- The manifest's referenced demonstration posts, including `markdown-enhancements.md`, `expressive-code.md`, `content-annotations.md`, `markdown-includes.md`, `video.md`, `markdown-fields.md`, `collapse-panels.md`, `option-groups.md`, `image-grid-demo/index.md`, and `mdx-showcase.mdx`.
- Installed Astro implementations: `@astrojs/markdown-remark/dist/index.js`, its `mdx/create-processor.js`, and `@astrojs/mdx/dist/{index,vite-plugin-mdx,vite-plugin-mdx-postprocess,server,container-renderer}.js`.

## Manifest coverage and expanded forms

The table summarizes the audited implementation. The actual 34 base examples are generated from the manifest; this table is an audit explanation.

| Family | Declared forms | Additional catalog coverage and implementation evidence |
| --- | ---: | --- |
| abbreviation | 1 | Definition plus matching prose; native `abbr`, popover enhancement. `remark-abbreviations.mjs`. |
| acfun | 1 | Valid `acid`, required title, explicit `preload="none"` facade. `core/acfun.mjs`, `remark-acfun.mjs`, `rehype-component-acfun.mjs`. |
| admonition | 3 | All seven container types (`note`, `info`, `tip`, `important`, `warning`, `caution`, `details`), bracket/spaced/attribute titles; the **five** actual GitHub Alert types. `remark-admonitions.mjs` has separate type and alert allowlists. `INFO` and `DETAILS` are not falsely advertised as GitHub alerts. |
| artplayer | 1 | Actual current implementation is native SSR `<video>`, not an installed ArtPlayer widget. Controls with `preload="none"`; a placeholder source is not claimed playable. `core/artplayer.mjs`, `rehype-component-artplayer.mjs`. |
| audio-reader | 1 | Directive label plus existing local MP3, activation-only playback. `remark-audio-reader.mjs`, `rehype-component-audio-reader.mjs`. |
| bilibili | 1 | Valid BV ID, title, selected part `p`, facade without provider preload. `core/bilibili.mjs`, `remark-bilibili.mjs`. |
| code-tree | 2 | Explicit multi-file fenced-code container, entry/height/icon parameters, and repository-confined directory import. `code/remark-code-tree.mjs`, `containers/rehype-code-tree.mjs`. |
| collapse-panels | 2 | Plain, expanded, accordion, attribute form, `:+` and `:-` item state. Native `details[name]`. `remark-collapse-panels.mjs`, `containers/rehype-collapse-panels.mjs`. |
| content-annotation | 2 | Reference **and definition together** so the gallery has a real popover; repeated definitions. `remark-content-annotations.mjs`. An undefined standalone reference is intentionally preserved as text by the parser. |
| expressive-code | 1 | Titles, filename comments, four frame modes, line/range/text/regex markers, insertion/deletion markers, marker labels, diff+language, wrap, indentation, line numbers/start number, collapsed ranges and ANSI. `integrationsConfig.ts`, `plugins/expressive-code/`, `expressive-code.md`. |
| fields | 1 | Field group, required/optional/deprecated flags, type and default. The manifest stores this example's newlines as literal `\\n`; the catalog normalizes **only this example**. `remark-fields.mjs`, `containers/rehype-fields.mjs`. |
| file-tree | 2 | Nested lists and terminal trees, ASCII/Unicode branches, simple/colored icons, collapsed directories, `++`/`--`, comments and emphasis. `code/remark-file-tree.mjs`, `containers/rehype-file-tree.mjs`. |
| github-card | 1 | Native SSR repository link plus optional API metadata enhancement. `rehype-component-github-card.mjs`, `github-cards.ts`. Enhanced metadata is not offline. |
| image-grid | 1 | Columns 1–6, aspect ratios, cover/contain, two real local images. Native DOM class is **`image-grid`**, not `m3-image-grid`. `rehype-component-image-grid.mjs`. |
| image-presentation | 1 | Width+caption, width-only and caption-only. Valid integer widths 1–100; invalid tokens remain in alt text. `rehype-markdown-images.mjs`. |
| include | 3 | Whole-file, closed range, open-start range, open-end range and named region. Catalog points at existing `src/content/snippets/include-example.md`. Reads are source-context dependent and confined to the repository. `remark-includes.mjs`. |
| marker | 2 | Default plus all five semantic variants; invalid variants are not rewritten. `remark-marker.mjs`, `rehype-component-marker.mjs`. |
| math | 2 | Inline and display KaTeX. Registered `remark-math` and `rehype-katex`; display overflow runtime is separate. |
| mermaid | 1 | Native `data-mermaid` fallback and real Mermaid runtime; no handwritten SVG replacement. `remark-mermaid.mjs`, `rehype-mermaid-fallback.mjs`, `mermaid.ts`. |
| option-groups | 1 | Independent and synchronized groups, explicit active tab and stable values. `remark-option-groups.mjs`, `containers/rehype-option-groups.mjs`, `option-groups.ts`. |
| spoiler | 1 | Actual directive renderer and native spoiler runtime. `rehype-component-spoiler.mjs`, `spoilers.ts`. |
| steps | 2 | Attribute and bracket title forms plus custom start. `containers/rehype-steps.mjs`. |
| youtube | 1 | Valid 11-character ID, required title and zero-preload facade. `core/youtube.mjs`, `remark-youtube.mjs`. |

Parameter values such as video IDs, arbitrary titles, code languages and all possible line ranges are represented as parameterized forms, rather than multiplying the catalog into an arbitrary or infinite list. Every supported parameter remains available in each entry's manifest owner and pattern.

## Syntax deliberately outside the custom manifest

The manifest explicitly excludes ordinary CommonMark/GFM and metadata. The production Astro Markdown processor supplies:

- ATX levels 1–6 and setext headings; paragraphs; soft and hard breaks; emphasis/strong and nesting; inline and escaped-backtick code; blockquotes and nested quotes.
- Three unordered-list delimiters, ordered lists including `)` delimiters, starting numbers, nested and loose lists, thematic breaks, links and reference/collapsed/shortcut links, images/reference images/linked images, backtick/tilde fences, indented code, escaping and character references.
- GFM tables/alignment, task lists, strikethrough and literal URL/email linking; footnote references and multi-block definitions.
- Astro-default `remark-smartypants` punctuation. This is not inferred from a demo's prose: the installed `createMarkdownProcessor` explicitly installs `remarkGfm` and `remarkSmartypants` according to defaults.
- Raw HTML through `remark-rehype` with `allowDangerousHtml` and final `rehype-raw`: semantic inline markup, details/summary, blocks, comments and native audio/video.

Automatic heading IDs/anchors, reading time, excerpts, section wrappers, responsive table scroll, feature probes, image optimization, code-copy setup, and font/theme inheritance are **rendering behavior**, not separate author syntaxes. They are exercised by the gallery's real pipeline rather than counted as invented syntax families.

The demo `markdown.md` contains some Pandoc-oriented prose (definition lists, line blocks and table captions). No definition-list or Pandoc-line-block parser is registered in `siteRemarkPlugins`. Those passages are not evidence that such grammars are implemented. They are not presented as supported forms in the catalog.

## MDX: site support and native preview verification

`mdx-showcase.mdx` demonstrates actual imports of Svelte atoms, `export const`, JavaScript expressions, JSX lists/conditions, props, display-only component SSR, and `client:visible` islands. The catalog also covers ESM named imports, fragments, JSX comments/spread props, asset imports, Astro components and the Astro hydration directive families (`client:load`, `idle`, `visible`, `media`, `only`).

There is no separate universal MDX component-name registry to guess: authors import real component modules, aliases are resolved by the integration, and user overrides are resolved through the existing component overlay registry.

The original native preview called `createMarkdownProcessor(...).render()` only. That does **not** evaluate MDX ESM or JSX and cannot emit component islands. All 18 verified MDX entries now declare `format: "mdx"`, `previewRenderer: "mdx"` and `supportedPreview: true`; the gallery sends that format to the native module compiler. No escaped JSX is presented as a successful component preview.

During this audit a new native virtual-module MDX endpoint was implemented by the root task. All 18 MDX examples were sent with `format: "mdx"`. **13 static MDX examples returned HTTP 200 with actual compiler output**: imports (real `m3-card`), exports, expression (`2 + 2` rendered as `4`), JSX blocks/fragments/mapping/conditions/comments/spread props, named imports, local asset imports, component props and an imported Astro PageHeader. The initial Astro example was corrected to the actual path `@components/atoms/display/PageHeader.astro` and then passed.

The **five hydration directive examples** (`client:visible`, `load`, `idle`, `media`, `only`) initially exposed missing import metadata because a prepended title caused section wrapping before ESM registration. The native endpoint now keeps ESM at the module root. Subsequent browser checks exposed bare and double-resolved renderer URLs; the native container now resolves component/before-hydration URLs while preserving existing Vite browser URLs. Imported component modules attach their actual CSS.

Final Chrome verification passed all five: the **specific** Switch/Button island's `ssr` attribute is removed, native `.m3-switch__track` width and `.m3-button` height prove component CSS is attached, and both Switch examples respond to keyboard toggling after hydration. The media directive is tested at a matching desktop width. The presence of a generic `astro-island` in a full preview is not used as proof: the page's baseline Snackbar is already an island.

The installed `@astrojs/mdx` Vite plugin supplies the native compilation route: it asks the configured Markdown processor for `createMdxRenderer`, processes a real `.mdx` module with its file ID/frontmatter, resolves imports, supplies Astro JSX runtime metadata, and postprocesses script/style propagation. `src/integration/studio-mdx.ts` now provides in-memory `.mdx` and `.astro` modules to that actual Vite path; `src/utils/studio-mdx-container.ts` renders them using registered Astro JSX/Svelte/React server renderers. Hydration still requires verified import metadata and client asset URLs. Calling the Markdown `.render()` method, substituting React DOM rendering, or running an unrelated MDX parser would not preserve this contract. A real existing `.mdx` page iframe is a valid preview of that existing page, but does not prove an unsaved MDX edit was compiled.

## Native preview and network behavior

`SyntaxLibrary.tsx` sends the exact example to `url('/__studio/preview/')` and displays the server's full document in an iframe. It does not implement a second Markdown renderer, code highlighter, diagram renderer or formula renderer. Font/theme variables are forwarded to the native iframe exactly as in the editor. Iframes load near the viewport, unmount offscreen, and successful HTML is cached with a bound of 40 entries.

| Example type | What can be shown without a remote provider request? | Boundary |
| --- | --- | --- |
| Standard text, containers, annotations, tabs, math, trees, code, Mermaid | Native SSR output and locally bundled runtimes | Mermaid and interactive enhancements require native runtime initialization, not just HTML serialization. |
| Local images | Existing `/images/albums/AcgExample/07.webp` and `/08.webp`; `/logo/icon.webp` | Local asset requests still occur. Gallery thumbnails are actual images, not fabricated remote placeholders. |
| Audio reader | Label and controls with existing `/assets/music/url/cl.mp3` | The file is requested on activation; preload is none. |
| YouTube/Bilibili/AcFun | Real native SSR facade with a valid identifier/title and `preload="none"` | Activation loads the remote provider. `preload="auto"` is deliberately not used by gallery examples. |
| ArtPlayer family / native video | The actual native `<video controls preload="none">` shell | `/videos/example.mp4` is a source placeholder; there is no claim that a playable example file exists. |
| GitHub card | Native SSR repository link | The optional native `github-cards.ts` enhancement automatically requests GitHub metadata and the avatar. An offline display must retain the SSR link while skipping that optional enhancement; fabricated stars/descriptions are forbidden. |

## Verification evidence and gaps

On the final snapshot, **all 183 `supportedPreview` examples were POSTed to the running native endpoint and returned HTTP 200 with a full native document** using their declared Markdown/MDX/metadata renderer and compact gallery presentation. Every custom extension example additionally passed a semantic DOM marker check using `hast-util-from-html`; this inspected actual HTML elements/properties, not CSS text. Static MDX expressions/components, exact client island metadata and parsed-frontmatter output were also asserted. All 34 manifest forms were included, with **zero failures**. This verifies server parsing/output; browser behavior is separately covered by the retained gallery/hydration tests below.

| Gap | Truthful current behavior | Required additional verification |
| --- | --- | --- |
| Editable MDX | All 18 forms compile; all five client directives pass actual Chrome hydration and component CSS checks | Keep compiler/import resolution and island assets on the native Astro path; validate additional author components according to their own props/runtime needs. |
| Frontmatter | `format: "metadata"` parses YAML, extracts its title, then native-renders only the body | Verified HTTP 200, actual `A new post` heading and `Post body.` output, with no leaked YAML field text. This remains a preview, not a repository write. |
| Media interaction | Native controls/facades | Browser activation, failed-source fallback and provider/network behavior. |
| Relative includes, directory imports and local images | Depends on validated document source context | Test nested `.md` and `.mdx` source locations and package-mode content overlays. Root-owned preview adapter supplies this context. |
| Gallery runtimes | Native full HTML and script imports | Browser tests for Mermaid, tabs, abbreviations, spoilers, code copy/collapse and history/preview theme switching. |
| User plugin scripts | The shared processor executes registered extensions | They need author-supplied form metadata to appear in a finite gallery. Unknown grammars are not guessed. |

### Executable coverage check

The catalog exports `assertSyntaxCatalogCoverage()`. It asserts unique IDs, nonempty source, source/example parity, every `(manifestId, formIndex)` pair, and that an enabled MDX example explicitly selects the native MDX renderer. The following PowerShell command runs it without writing helper files:

```powershell
@'
import fs from 'node:fs';
import ts from 'typescript';
import { fromHtml } from 'hast-util-from-html';
const manifest = JSON.parse(fs.readFileSync('src/plugins/markdown/manifest.json', 'utf8'));
const source = fs.readFileSync('src/components/organisms/affine-studio/syntax-catalog.ts', 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  reportDiagnostics: true,
});
if (compiled.diagnostics.length) throw new Error('Catalog syntax diagnostics');
const js = compiled.outputText.replace(/^import manifest from[^\n]+\n/m,
  `const manifest = ${JSON.stringify(manifest)};\n`);
const catalog = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
console.log(catalog.assertSyntaxCatalogCoverage());
const classMarkers = {
  abbreviation: 'm3-abbreviation', admonition: 'm3-admonition',
  'code-tree': 'm3-code-tree', 'expressive-code': 'expressive-code',
  fields: 'm3-field', 'file-tree': 'm3-file-tree', 'image-grid': 'image-grid',
  math: 'katex', mermaid: 'markdown-mermaid', spoiler: 'm3-spoiler',
  steps: 'm3-steps', 'option-groups': 'm3-option-group',
};
const propertyMarkers = {
  acfun: 'dataAcfun', 'audio-reader': 'dataAudioReader',
  bilibili: 'dataBilibili', 'github-card': 'dataGithubCard', youtube: 'dataYoutube',
};
function elements(root) {
  const found = [];
  function walk(node) {
    if (node.type === 'element') found.push(node);
    for (const child of node.children ?? []) walk(child);
  }
  walk(root);
  return found;
}
if (process.env.STUDIO_PREVIEW_URL) {
  const entries = catalog.syntaxCatalog.filter(entry => entry.supportedPreview);
  for (const entry of entries) {
    const response = await fetch(process.env.STUDIO_PREVIEW_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markdown: entry.source, title: entry.name, documentId: 'guide', format: entry.previewRenderer ?? entry.format }),
      signal: AbortSignal.timeout(30000),
    });
    const result = await response.json();
    if (!response.ok || typeof result.html !== 'string' || !result.html.includes('<html'))
      throw new Error(`Native preview failed: ${entry.id}: ${result.error ?? response.status}`);
    const nodes = elements(fromHtml(result.html));
    const hasClass = name => nodes.some(node => (node.properties.className ?? [])
      .some(value => value === name || value.startsWith(name + '__')));
    const hasTag = name => nodes.some(node => node.tagName === name);
    let semantic = true;
    if (classMarkers[entry.manifestId]) semantic = hasClass(classMarkers[entry.manifestId]);
    if (propertyMarkers[entry.manifestId]) semantic = nodes.some(node =>
      Object.hasOwn(node.properties, propertyMarkers[entry.manifestId]));
    if (entry.manifestId === 'include') semantic = !result.html.includes('@include:') &&
      (hasTag('h2') || hasClass('expressive-code'));
    if (entry.manifestId === 'marker') semantic = hasTag('mark');
    if (entry.manifestId === 'artplayer') semantic = hasTag('video');
    if (entry.manifestId === 'collapse-panels') semantic = hasTag('details');
    if (entry.manifestId === 'image-presentation') semantic = hasTag('img');
    if (entry.manifestId === 'content-annotation') semantic = nodes.some(node =>
      Object.hasOwn(node.properties, 'popover'));
    if (entry.id === 'mdx:expression') semantic = result.html.includes('Two plus two is 4');
    if (['mdx:imports', 'mdx:spread-props'].includes(entry.id)) semantic = hasClass('m3-card');
    if (entry.id === 'mdx:astro-component') semantic = hasClass('page-header');
    if (entry.id === 'metadata:frontmatter') semantic = result.html.includes('A new post') &&
      result.html.includes('Post body.') && !result.html.includes('tags: [Writing');
    if (!semantic) throw new Error(`Native semantic output missing: ${entry.id}`);
  }
  console.log(`Native-rendered ${entries.length} catalog examples.`);
}
'@ | node --input-type=module
```

Set `STUDIO_PREVIEW_URL` to the running, base-aware `__studio/preview/` endpoint to repeat native server coverage. This command intentionally does not load browser runtimes or remote media providers. It complements rather than replaces browser interaction tests.

### Retained gallery and hydration tests

`tests/site/affine-syntax.spec.ts` passed **4 tests in 26.3 seconds** on the final native MDX pipeline:

- Catalog coverage is derived from the live manifest and asserts every form, without assuming a fixed family count.
- Desktop 1440px and mobile 390px tests verify all 183 cards, category filtering, search, the actual native admonition iframe, source toggle, inline expanded native preview, exact source insertion and absence of horizontal overflow.
- All five MDX client directives hydrate the exact imported Svelte component, load its actual CSS, and preserve Switch keyboard behavior. The tests do not infer hydration from the unrelated baseline Snackbar island.

Run `pnpm.cmd exec playwright test tests/site/affine-syntax.spec.ts` against the local Studio server. The native gallery transport sends `presentation: "gallery"` for compact cards and `"document"` for expanded views; that presentation is part of the HTML cache key so a full preview cannot reuse a compact document accidentally.

## 2026-11-30 Chinese authoring pass

The author-facing Chinese surface is now independent of the raw English catalog
metadata while still using the exact same 183-entry catalog and native renderer:

- `syntax-localization.ts` provides curated Chinese names and descriptions for all
  183 current entries, plus a Chinese example transform used for preview and
  insertion. All 183 localized examples contain Chinese natural-language content;
  identifiers, paths, commands and framework tokens remain literal.
- `previewNotes`, format labels, search text and preview document titles are
  localized in Chinese mode. Technical tokens such as `MDX`, `JSX`, `HTML` and
  repository paths are intentionally not renamed.
- The docked handbook and full-screen library share the same source catalog.
  Hover/focus selects a native iframe preview after a 140 ms debounce; the docked
  list stays open after insertion for repeated authoring, while full-screen
  insertion returns to the editor.
- The slash menu renders the same Chinese names/descriptions and previews the
  localized example through `/__studio/preview/`; it does not add another parser.
- `tests/studio-syntax-localization.test.mjs` fails if a live manifest form lacks
  a curated Chinese name, Chinese description, Chinese example or localized
  preview note. This is the guard for future manifest additions.

Verified in isolation while parallel file/history work was running:

- `node --test tests/studio-syntax-localization.test.mjs`: pass.
- All **183/183** localized examples were posted to the running native
  `/__studio/preview/` endpoint with their declared Markdown/MDX/metadata
  renderer; all returned a complete native HTML document with zero failures.
- `affine-syntax.spec.ts`: **4/4 passed**, including desktop and 390px galleries,
  native admonition previews, source/insert/expand behavior and native MDX
  hydration with imported Svelte component CSS and Switch keyboard behavior.
- `affine-editor.spec.ts`: **14/14 passed**, including the complete 183-entry
  slash menu, keyboard navigation, localized MDX/frontmatter insertion, docked
  Chinese handbook and native preview.
- `affine-librechat.spec.ts`: **4/4 passed**, including the full AI page,
  390px welcome wrapping, host light/dark propagation and writing-sidebar mount.

Traditional Chinese currently reuses the Simplified curated map. A dedicated
`zh_TW` terminology pass remains a future localization task; it is not an
English fallback.
