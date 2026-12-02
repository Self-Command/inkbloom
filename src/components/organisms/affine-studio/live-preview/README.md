# Obsidian-style editor modes

This module keeps one CodeMirror 6 view and one undo history while exposing:

- `source`: raw Markdown, no live decorations;
- `live`: Obsidian-style inline preview plus native Inkbloom block previews;
- `reading`: the writing desk hides CodeMirror and uses the existing native
  Inkbloom reading iframe. The module can also provide a read-only CodeMirror
  display for consumers that need an inline reading canvas.

## Donors

- `@atomic-editor/editor@0.6.2`, MIT, commit
  `b6ed65f01bde4510031bc7a495520bc1a7688c66`:
  inline Markdown decorations, GFM parser base, `==highlight==`, image widgets,
  WYSIWYG table widgets, task checkboxes, smart lists, emphasis pairing, code
  fence helpers, curated fenced-code grammars and read-only Compartment
  behavior.
- `silverbulletmd/silverbullet`, MIT, commit
  `90f93c4ae74d47176beae0d3e9d6efa01326816f`:
  block `WidgetType`, cursor-reveal, atomic block selection and object-preview
  lifecycle used as the template for `InkbloomBlockPreview`. Inkbloom does not
  embed the SilverBullet runtime.

The complete donor checkouts live under `tools/references/` and are ignored by
Git. Their MIT license files are retained beside this module.

## Integration

At editor creation:

```ts
const context = {
  documentId: document.id,
  format: document.format ?? "markdown",
};

extensions: [
  // ...existing CodeMirror extensions
  editorDisplayModeExtension("source", context),
]
```

After the view exists and whenever the user changes mode:

```ts
configureEditorDisplayMode(view, mode, context);
```

Where `mode` is `"live" | "source" | "reading"`.

For the Inkbloom writing desk, `reading` should continue to use the native
iframe preview; the CodeMirror display mode only needs to toggle between
`"live"` and `"source"`:

```ts
configureEditorDisplayMode(
  view,
  mode === "reading" ? "source" : mode,
  context,
);
```

`viewMode` itself must be the three-value union:

```ts
type ViewMode = "live" | "source" | "reading";
```

Recommended render rules:

- `live` / `source`: show the CodeMirror pane, hide the outer preview iframe;
- `reading`: hide the CodeMirror pane, show the existing native Inkbloom iframe;
- remove `split` from state, toolbar buttons, CSS and mobile fallbacks.

The caller must keep `context.documentId` current. The mode function updates
the CodeMirror root with `data-editor-mode`. The owning React view writes
`data-editor-mode` on `.as-write`, which the bundled CSS uses to hide gutters
and apply the live-preview measure.

Inkbloom block widgets use the existing `/__studio/preview/` endpoint with
`presentation: "inline"` for inline-only syntaxes and `presentation: "gallery"`
for containers and fenced blocks. Ordinary Markdown is decorated locally;
frontmatter is replaced by the local `FrontmatterProperties` panel and is never
posted by that widget to the renderer. Reading mode continues to use the
existing `publicDocument` request so the native page can derive its title.

The properties panel follows SilverBullet's Object Form field model: text,
number, boolean, date, tags/lists, media, links, objects and unknown fields.
It masks password/secret values, exposes an explicit source toggle, and the
reading mode reuses the same renderer above the native iframe.

The live extension set mirrors Atomic Editor's default surface: GFM via
`markdownLanguage`, `inlinePreview`, `imageBlocks`, `tables`, code-language
grammars, `highlightMarkdown`, smart-list/emphasis/code-fence input helpers,
multi-selection and rectangular selection. Inkbloom keeps its existing complete
find/replace panel instead of mounting Atomic's smaller search panel, and
reading mode remains the native Inkbloom iframe.

All `--atomic-editor-*` theme tokens are mapped to Inkbloom semantic tokens in
`live-preview.css`; there is no second palette or font system.

The preview route injects the complete Markdown style pack, `mermaid.css`, and
KaTeX CSS. Inline iframes start at 24px, block iframes at 72px, and both resize
to the rendered Inkbloom content without the browser's 150px iframe fallback.
