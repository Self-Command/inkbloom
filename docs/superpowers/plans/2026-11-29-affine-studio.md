# AFFiNE writing workspace implementation plan

**Goal:** Build the approved high fidelity writing workspace by adapting the MIT AFFiNE frontend at commit `92fa91066c50a46dda955417de9ab2e27569ed9b`.

**Architecture:** An isolated React island inside Inkbloom's existing Astro Layout. AFFiNE button, input, sidebar menu and view styles are vendored with their MIT notice. Application services are replaced by small local prototype adapters; the main blog keeps its Svelte runtime. The same Inkbloom font loader and theme engine supply every color and font. No rejected prototype code is reused.

**Scope:** Six real routes: content, write, AI, files, history and settings. Files/history read the real local Git repository through a read-only adapter and use the Payload CMS 3 admin structure. AFFiNE supplies the workspace/editor shell. HuggingFace Chat UI supplies the complete AI app, including a writing-page side panel. Local drafts/preferences persist in the browser. Git push is not implemented. The authorized scope includes real provider-configurable AI, workspace MCP file tools, a separate in-editor AI workflow, and an audited 183-example syntax gallery. Development preview uses the existing Markdown/MDX compiler and native runtime.

**Tasks:**

- [x] Vendor AFFiNE UI leaves and their source/changes manifest; bridge tokens to Inkbloom.
- [x] Add scoped React/Vanilla Extract integration in the shared integration entry.
- [x] Implement workspace shell, search, navigation, theme controls and responsive rail.
- [x] Implement content/file browsers from AFFiNE explorer composition and actual source files.
- [x] Implement source editing, manifest slash completion, local drafts and native pipeline preview.
- [x] Lift AFFiNE history/settings body compositions into full routes, with local adapters.
- [x] Integrate all ten locales, preserve placeholder parity, development-only authoring routes.
- [x] Replace the rejected assistant-ui chat with the complete HuggingFace Chat UI application.
- [x] Add a local model bridge/provider settings flow and provider model refresh.
- [x] Expose the existing recoverable workspace tools through a loopback MCP server.
- [x] Embed the same Chat UI in the writing page and attach current document/selection.
- [x] Rebuild files/history with Payload CMS admin patterns and real read-only Git data.
- [x] Add separate editor AI with source-snapshot protection.
- [x] Audit grammar variants and provide native preview cards; slash menu keyboard insertion fixed.
- [ ] Re-run the complete route, accessibility, mobile, manifest, type and production build verification after final cleanup.

**Acceptance:** Every major section is a separate page, no drawer navigation; original AFFiNE compact geometry and coherent component family; no fabricated publish/AI state; running preview shown to user. Copyright/license retained and source adaptations documented.
