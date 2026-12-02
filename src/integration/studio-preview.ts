import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import type { ViteDevServer } from "vite";
import { parse } from "yaml";
import { renderStudioMdx } from "./studio-mdx.ts";
import {
	isLoopbackStudioRequest,
	isSameLoopbackOrigin,
} from "./studio-request.ts";
/** Development-only authoring bridge. No writes, no public deployment endpoint. */
export function registerStudioPreview(
	server: ViteDevServer,
	packageSrc: string,
): void {
	const base = server.config.base.replace(/\/$/, "");
	server.middlewares.use(
		`${base}/__studio/preview/`,
		async (req, res, next) => {
			if (req.method !== "POST") {
				next();
				return;
			}
			let body = "";
			try {
				const scriptNonce = randomUUID().replaceAll("-", "");
				const origin = req.headers.origin;
				if (
					!isLoopbackStudioRequest(req) ||
					!isSameLoopbackOrigin(req, origin)
				) {
					res.statusCode = 403;
					res.end("Origin is not allowed");
					return;
				}
				if (
					!req.headers["content-type"]
						?.toLowerCase()
						.includes("application/json")
				) {
					res.statusCode = 415;
					res.end("Content-Type must be application/json");
					return;
				}
				for await (const chunk of req) {
					body += chunk;
					if (body.length > 2_000_000) {
						res.statusCode = 413;
						res.end();
						return;
					}
				}
				const input = JSON.parse(body);
				if (typeof input.markdown !== "string") throw Error("Invalid Markdown");
				const modulePath = join(
					packageSrc,
					"utils/studio-preview.ts",
				).replaceAll("\\", "/");
				const { renderStudioMarkdown } = await server.ssrLoadModule(modulePath);
				let source = input.markdown;
				const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
				if (input.format === "metadata" && !frontmatter)
					throw Error("Frontmatter requires opening and closing --- lines");
				if (frontmatter) {
					const metadata = parse(frontmatter[1]);
					if (!metadata || typeof metadata !== "object")
						throw Error("Frontmatter must contain a YAML object");
					input.title = metadata.title ?? input.title;
					source = source.slice(frontmatter[0].length);
				}
				const presentation =
					input.presentation === "inline"
						? "inline"
						: input.presentation === "gallery"
							? "gallery"
							: "document";
				const gallery = presentation === "gallery";
				let markdown =
					gallery || /^\s*#\s+/.test(source) || !input.title
						? source
						: `# ${String(input.title).replace(/[\r\n]/g, " ")}\n\n${source}`;
				let rendered: string;
				if (input.format === "mdx") {
					// ESM imports must remain at the MDX module root before remark-sectionize
					// creates heading sections, just as in the site's source .mdx documents.
					const leadingTitle = /^#\s+([^\n]*)\n\n?/.exec(markdown);
					if (leadingTitle) markdown = markdown.slice(leadingTitle[0].length);
					rendered = await renderStudioMdx(
						server,
						packageSrc,
						markdown,
						scriptNonce,
					);
					if (!gallery && !/<h1(?:\s|>)/.test(rendered))
						rendered = `<h1>${String(leadingTitle?.[1] ?? input.title ?? "MDX")
							.replaceAll("&", "&amp;")
							.replaceAll("<", "&lt;")
							.replaceAll(">", "&gt;")}</h1>${rendered}`;
				} else
					rendered = await renderStudioMarkdown(markdown, input.documentId);
				const previewLabel = String(input.title ?? "Inkbloom")
					.replaceAll("&", "&amp;")
					.replaceAll('"', "&quot;")
					.replaceAll("<", "&lt;")
					.replaceAll(">", "&gt;");
				if (gallery && !/<h1(?:\s|>)/.test(rendered))
					rendered =
						`<h1 style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)">${previewLabel}</h1>` +
						rendered;
				const address = server.httpServer?.address();
				if (!address || typeof address === "string")
					throw Error("Preview server not ready");
				const addressHost =
					address.address === "::1"
						? "[::1]"
						: address.address === "::"
							? "127.0.0.1"
							: address.address;
				const native = await fetch(
					`http://${addressHost}:${address.port}${base}/studio/preview/`,
				).then((r) => r.text());
				if (
					!native.includes("<!--STUDIO_PREVIEW_START-->") ||
					!native.includes("<!--STUDIO_PREVIEW_END-->")
				)
					throw Error("Native preview template is unavailable");
				const trustedTemplate = native.replace(
					/<script\b(?![^>]*\bnonce=)/gi,
					`<script nonce="${scriptNonce}"`,
				);
				const html = trustedTemplate
					// Swup owns top-level navigation/history. An about:srcdoc preview is an
					// isolated reading document and must not install the navigation bootstrap.
					.replace(
						/<script\b[^>]*src="\/@id\/astro:scripts\/page\.js"[^>]*><\/script>/g,
						"",
					)
					.replace(
						/<script\b[^>]*src="[^"]*dev-toolbar[^"]*"[^>]*><\/script>/g,
						"",
					)
					.replace(
						/(<main id="studio-native-preview"[^>]*aria-label=")[^"]*(")/,
						(_match, start, end) => start + previewLabel + end,
					)
					.replace(
						/<!--STUDIO_PREVIEW_START-->[\s\S]*?<!--STUDIO_PREVIEW_END-->/,
						() => rendered,
					)
					.replace(
						"</head>",
						presentation === "inline"
							? "<style>html,body{margin:0!important;min-height:0!important;background:transparent!important;overflow:hidden!important;font-size:0!important;line-height:0!important}#page-height-extend{display:none!important}body>:not(#studio-native-preview):not(script):not(style):not(link){display:none!important}#studio-native-preview{min-height:0!important;padding:0!important;background:transparent!important}.markdown-content{font-size:13px;line-height:1.65}.markdown-content>:first-child,#studio-preview-markdown>:first-child{margin-top:0!important}.markdown-content>:last-child,#studio-preview-markdown>:last-child{margin-bottom:0!important}</style></head>"
							: gallery
								? "<style>html,body{min-height:0}#page-height-extend{display:none!important}#studio-native-preview{min-height:0!important;padding:16px 18px}.markdown-content{font-size:13px;line-height:1.65}.markdown-content pre{margin-block:8px}</style></head>"
								: "</head>",
					);
				const authoredScript = (attrs: string, body: string) => {
					const source = body.trim();
					return (
						(!attrs.includes("nonce=") && /\bsrc\s*=/.test(attrs)) ||
						(source.length > 0 && input.markdown.includes(source))
					);
				};
				const scriptTags = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
				const baseHTML = html.replace(
					scriptTags,
					(match, attrs: string, body: string) =>
						authoredScript(attrs, body) ? "" : match,
				);
				const trustedInlineHashes = [...baseHTML.matchAll(scriptTags)]
					.filter((match) => {
						const attrs = match[1];
						const body = match[2].trim();
						return (
							!attrs.includes("nonce=") &&
							!/\bsrc\s*=/.test(attrs) &&
							body.length > 0 &&
							/(?:self\.Astro|astro-island|astro:|customElements)/.test(body)
						);
					})
					.map(
						(match) =>
							`'sha256-${createHash("sha256").update(match[2]).digest("base64")}'`,
					);
				const csp = [
					"default-src 'none'",
					[
						"script-src",
						`'nonce-${scriptNonce}'`,
						"'strict-dynamic'",
						"'unsafe-eval'",
						...new Set(trustedInlineHashes),
					].join(" "),
					"style-src 'self' 'unsafe-inline' http: https: data:",
					"img-src 'self' data: blob: http: https:",
					"media-src 'self' data: blob: http: https:",
					"font-src 'self' data: http: https:",
					"connect-src 'self' http: https: ws: wss:",
					"worker-src 'self' blob:",
					"object-src 'none'",
					"frame-src 'none'",
					"base-uri 'none'",
					"form-action 'none'",
				].join("; ");
				const cspHTML = baseHTML.replace(
					/<head(\s[^>]*)?>/i,
					(match) =>
						`${match}<meta http-equiv="Content-Security-Policy" content="${csp}">`,
				);
				if (!cspHTML.includes('http-equiv="Content-Security-Policy"'))
					throw Error("Preview document is missing a head element");
				res.setHeader("Content-Type", "application/json;charset=utf-8");
				res.setHeader("Cache-Control", "no-store");
				res.setHeader("X-Content-Type-Options", "nosniff");
				res.setHeader("Referrer-Policy", "no-referrer");
				res.end(JSON.stringify({ html: cspHTML }));
			} catch (error) {
				res.statusCode = 500;
				res.setHeader("Content-Type", "application/json");
				res.end(
					JSON.stringify({
						error: error instanceof Error ? error.message : "Preview failed",
					}),
				);
			}
		},
	);
}
