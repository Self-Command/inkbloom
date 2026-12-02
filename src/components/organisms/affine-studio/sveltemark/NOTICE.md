# SvelteMark source notice

`Editor.svelte` is ported from SvelteMark:

- Project: <https://github.com/MasFana/sveltemark>
- Commit: `a34cf7e` (`fix(mermaid): prevent text clipping in diagrams`)
- License: MIT, see `LICENSE`

The upstream CodeMirror 6 editor implementation is retained, including its
Markdown completion, search, folding, multi-selection, context menu, keyboard
shortcuts, smart emphasis handling and scroll measurement.

Inkbloom changes are limited to integration seams:

- CodeMirror colour/font tokens inherit the Inkbloom theme.
- The upstream editor exposes its `EditorView`, document, extension compartment
  and word-wrap preference to the React host.
- Inkbloom injects its slash-command, selection/AI, media drop, save and
  live-preview extensions.
- Visible editor labels are localized to Simplified Chinese.

Inkbloom's own native preview endpoint remains the only Markdown/MDX renderer.
SvelteMark's `Preview.svelte`, Dexie database, file tree and application shell
are not used because Inkbloom already owns content storage, files, history and
rendering.
