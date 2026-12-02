# Source / Live / Reading editor candidates

Date: 2026-12-01

Scope: selecting a real open-source donor for the Inkbloom writing desk. The
editor must expose source editing, a live rendered view, and a reading view,
while keeping Inkbloom's Markdown/MDX renderer as the only publishing truth.

Obsidian itself is closed source. The following projects are public source
donors, not a claim that Obsidian's proprietary client was cloned.

## Shortlist

| Project | License | Source view | Live view | Reading view | Fit / risk | Interactive demo |
| --- | --- | --- | --- | --- | --- | --- |
| Vditor | MIT | `sv` mode | `ir` and `wysiwyg` modes | static `Vditor.preview` renderer | Most complete web editor and active; tied to Lute parser, so Inkbloom renderer must remain the final preview truth | [Official demo](https://b3log.org/vditor/demo/index.html) |
| StackEdit | Apache-2.0 | Side editor | Live side preview | Reader mode toggles the editor away | Closest out-of-box three-view workflow for this requirement; older Vue code and maintenance is slower | [Official demo](https://stackedit.io/app) |
| MDXEditor | MIT | Source/diff modes | Rich-text editor | `readOnly` rich-text mode | Active React project with mature toolbar and frontmatter plugin; it is WYSIWYG rather than Obsidian marker-hiding live preview | [Official demo](https://mdxeditor.dev/editor/demo) |
| ByteMD | MIT | Editor panel | Split editor/preview | Preview panel | Lightweight and easy to study; fewer advanced editing capabilities and less active than Vditor | [Official demo](https://bytemd.js.org/playground/) |
| SilverBullet | MIT | CodeMirror source/read-only paths | CodeMirror live-preview widgets | Read-only page mode | Closest architecture to the existing Inkbloom/CodeMirror work and has frontmatter/object properties; no polished hosted editor demo | [Project docs](https://silverbullet.md/) |

## Evaluated but not recommended as the primary editor

| Project | License | Why not primary |
| --- | --- | --- |
| HedgeDoc | AGPL-3.0 | Strong collaborative editor, but it is a complete server application, not a drop-in three-view component. The public demo currently requires authentication. |
| Toast UI Editor | MIT | Repository is archived / no longer maintained. |
| MarkText | MIT | Desktop Electron application; no clean browser-embed source/live/reading contract. |
| Zettlr | GPL-3.0 | Desktop writing application; GPL and desktop architecture make integration expensive. |
| Joplin | AGPL-3.0 / mixed | Desktop/mobile application with a large runtime; not a raw Markdown editor component. |
| SiYuan | AGPL-3.0 | Full knowledge-base application; AGPL and highly coupled editor/runtime. |

## Recommendation

1. **Vditor** if the priority is a modern, actively maintained, feature-rich
   browser editor with a real installed component and the least empty code.
2. **StackEdit** if the requirement is a literal source + live preview +
   reader-mode workflow and the older codebase is acceptable.
3. **SilverBullet** if the priority is Obsidian-like CodeMirror behavior,
   block widgets and structured frontmatter properties with the smallest
   conceptual leap from the current implementation.

## Local source clones

- `tools/references/candidates/vditor`
- `tools/references/candidates/stackedit`
- `tools/references/candidates/mdx-editor`
- `tools/references/candidates/hedgedoc`
- `tools/references/silverbullet`

## Strict stack-match review

The current Inkbloom editor stack is TypeScript, React 19 for Studio surfaces,
Astro/Svelte for the site shell, and CodeMirror 6 for Markdown.

| Project | Stack match | Three-view fit | Modern UI | License / activity |
| --- | --- | --- | --- | --- |
| MDXEditor | React 19 + TypeScript + CodeMirror 6 + Radix UI | Rich text / source / readOnly; no Obsidian marker-hiding live mode | Strongest modern component UI | MIT, active |
| HedgeDoc | Next 14 + React 18 + TypeScript + CodeMirror 6 | Edit / both / view plus a separate read-only note page | Bootstrap 5 application UI, not the newest visual language | AGPL-3.0, active |
| SilverBullet | Preact + TypeScript + CodeMirror 6 | Live CodeMirror widgets, source/read-only paths | Functional, not a modern design system | MIT, active |
| Vditor | TypeScript + Lute + DOM | IR live / SV source+preview / static preview | Dense utility UI | MIT, active |
| ByteMD | Svelte 3 + CodeMirror 5 | Editor / split / preview | Older | MIT, low maintenance relative to the others |

There is no project that simultaneously satisfies all four: exact
Astro/Svelte/React 19/CodeMirror 6 stack, Obsidian-style live rendering,
three independent modes, and a newest-generation visual system.

Closest choices:

- **MDXEditor** — best same-core-stack modern React component, but rich text
  architecture differs from Obsidian live preview.
- **HedgeDoc** — strongest complete edit/both/view application on
  CodeMirror 6, but AGPL and Bootstrap UI.
- **SilverBullet** — closest to Obsidian live-marker behavior, but Preact and
  a utilitarian UI.

## Second-pass candidates

These were found after excluding the first shortlist:

| Project | Stack | Modes | UI / activity | License | Demo |
| --- | --- | --- | --- | --- | --- |
| SvelteMark | Svelte 5, CodeMirror 6, TypeScript | source editor, split live preview, view-only | Small project, modern Svelte 5 app | MIT | <https://sm.fana.my.id> |
| Gravity UI Markdown Editor | React 19, TypeScript, CodeMirror 6, ProseMirror | WYSIWYG, markup, separate viewer package | Strong enterprise UI, active Yandex project | MIT | <https://preview.gravity-ui.com/md-editor/> |
| SoloMD | Vue 3, TypeScript, CodeMirror 6, Tauri | edit, preview, split, liveEdit, reading | Modern desktop workbench with a very complete mode model | MIT | <https://solomd.app> |
| Astro Editor | React 19, CodeMirror 6, Tailwind 4, Base UI, Tauri | source editor + structured frontmatter | Very modern macOS-native Astro content editor | AGPL-3.0 | source: <https://github.com/dannysmith/astro-editor> |
| ink-mde | TypeScript, CodeMirror 6, Solid.js, Svelte/Vue wrappers | single live editor + readOnly extension | Modern, compact, polished component | MIT | <https://github.com/davidmyersdev/ink-mde> |
