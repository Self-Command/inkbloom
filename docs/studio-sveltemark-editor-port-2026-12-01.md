# SvelteMark editor port

Date: 2026-12-01
Scope: `/studio/write/`

## Source

- Upstream: <https://github.com/MasFana/sveltemark>
- Pinned commit: `a34cf7e` (`fix(mermaid): prevent text clipping in diagrams`)
- License: MIT
- Local source checkout: `tools/references/candidates2/sveltemark`

The production copy is `src/components/organisms/affine-studio/sveltemark/`.
The upstream MIT license and source notice are retained beside it.

## What was ported

`Editor.svelte` is the upstream SvelteMark CodeMirror 6 editor with only the
integration seams required by Inkbloom:

- Markdown parser, completion, search, replace, folding, bracket matching,
  multiple selections and the upstream context menu/help overlay;
- upstream toolbar commands (`toggleBold`, `toggleItalic`, `toggleCode`,
  headings, lists, tables, links, code fences and selection handling);
- upstream scroll measurement and section APIs;
- React 19 host mounting/unmounting through Svelte 5 `mount`/`unmount`.

Inkbloom supplies:

- document save, draft and metadata lifecycle;
- slash commands and the 183-entry Inkbloom syntax catalog;
- media upload/insertion dialogs;
- AI selection actions and assistant sidebar;
- source/live/reading modes without split view;
- the only Markdown/MDX renderer: `/__studio/preview/`.

SvelteMark's `Preview.svelte`, Dexie database, file tree and application shell
are intentionally not copied. Inkbloom already has those systems and must keep
one content source of truth.

## Mode boundary

SvelteMark's native "live preview" is a split editor/preview layout. Inkbloom's
writing desk explicitly requires no split view, so:

- `source`: SvelteMark editor with raw Markdown;
- `live`: SvelteMark editor with Inkbloom/Atomic inline decorations and native
  Inkbloom block previews;
- `reading`: native Inkbloom reading iframe.

This preserves the upstream editor kernel while keeping Inkbloom's renderer as
the only preview truth.

## Theme and language

The upstream GitHub Dark palette is not used as a second theme. CodeMirror,
completion, search, context menu and help overlay use Inkbloom semantic tokens
for colour, font, surface, outline and scrollbar. Visible editor menus,
completion descriptions and shortcut labels are Simplified Chinese.

## Files

- `src/components/organisms/affine-studio/sveltemark/Editor.svelte`
- `src/components/organisms/affine-studio/sveltemark/SvelteMarkEditor.tsx`
- `src/components/organisms/affine-studio/sveltemark/workspace-extensions.ts`
- `src/components/organisms/affine-studio/sveltemark/sveltemark.css`
- `src/components/organisms/affine-studio/WriteView.tsx`

## Verification

```powershell
pnpm check
pnpm build
pnpm exec playwright test tests/site/affine-editor.spec.ts --workers=1
pnpm exec playwright test `
  tests/site/affine-syntax.spec.ts `
  tests/site/affine-syntax-insertion.spec.ts `
  tests/site/affine-slash-layout.spec.ts `
  tests/site/affine-media-insert.spec.ts `
  tests/site/affine-frontmatter-properties.spec.ts `
  tests/site/affine-syntax-preview.spec.ts `
  --workers=1
```

Results:

- editor acceptance: `34 passed`
- syntax/slash/media/frontmatter/preview acceptance: `29 passed`
- Astro check: `0 errors`, `0 warnings`
- production build: passed

## Local runtime note

Vite 8.3.8 currently hits its Windows `fetchModule` 60-second module-runner
timeout during cold Astro dev startup under Node 24/26 on this host. The
upstream issue is <https://github.com/vitejs/vite/issues/23131>, with the Astro
report at <https://github.com/withastro/astro/issues/15101>.

For local development on this machine, use Node `22.23.5` (Astro 7's declared
floor is `>=22.23.4`). The production build is unaffected. Do not patch Vite or
add a second editor renderer to work around this upstream development-only bug.
