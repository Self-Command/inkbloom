/** Build/server-only preview: the site's exact authoring plugin factory and
 * Expressive Code options. This module never enters the browser bundle. */

import { getImage } from "astro:assets";
import { createMarkdownProcessor } from "@astrojs/markdown-remark";
import { pluginCollapsibleSections } from "@expressive-code/plugin-collapsible-sections";
import { pluginLineNumbers } from "@expressive-code/plugin-line-numbers";
import { createSiteMarkdownProcessor } from "@utils/markdown-processor";
import type { ImageMetadata } from "astro";
import rehypeExpressiveCode from "rehype-expressive-code";
import { expressiveCodeConfig } from "@/config/expressiveCodeConfig";
import { expressiveCodeShared } from "@/config/integrationsConfig";
import { pluginCustomCopyButton } from "@/plugins/expressive-code/custom-copy-button";
import { pluginLanguageBadge } from "@/plugins/expressive-code/language-badge";

const sources = import.meta.glob("../content/posts/**/*.{md,mdx}", {
	query: "?raw",
	import: "default",
	eager: true,
});
const images = import.meta.glob(
	"../content/posts/**/*.{png,jpg,jpeg,webp,avif,gif}",
	{ import: "default", eager: true },
) as Record<string, ImageMetadata>;
const pipeline = createSiteMarkdownProcessor();
const pipelineOptions = pipeline.options as {
	remarkPlugins?: unknown[];
	rehypePlugins?: unknown[];
};
const renderer = createMarkdownProcessor({
	...pipelineOptions,
	syntaxHighlight: false,
	rehypePlugins: [
		...(pipelineOptions.rehypePlugins ?? []),
		[
			rehypeExpressiveCode,
			{
				...expressiveCodeShared,
				themes: [
					expressiveCodeConfig.lightTheme ?? expressiveCodeConfig.theme,
					expressiveCodeConfig.darkTheme ?? expressiveCodeConfig.theme,
				],
				plugins: [
					pluginCollapsibleSections(),
					pluginLineNumbers(),
					pluginLanguageBadge(),
					pluginCustomCopyButton(),
				],
			},
		],
	],
} as NonNullable<Parameters<typeof createMarkdownProcessor>[0]>);
export async function renderStudioMarkdown(
	markdown: string,
	documentId?: string,
): Promise<string> {
	const matching = Object.keys(sources).find(
		(path) =>
			path
				.split("/posts/")[1]
				.replace(/\.mdx?$/, "")
				.replace(/\/index$/, "") === documentId,
	);
	// Only a source found in the repository manifest can select a filesystem
	// context. Arbitrary paths supplied by an editing client are never opened.
	const fileURL = new URL(
		matching ?? "../content/posts/.studio-preview.md",
		import.meta.url,
	);
	const result = await (await renderer).render(markdown, { fileURL });
	// Astro's Markdown renderer emits image placeholders; its content runtime
	// normally resolves these after rendering. Apply the same getImage step to
	// the editing document, using its validated source-file context.
	const resolved = new Map<string, string>();
	for (const [full, encoded] of result.code.matchAll(
		/__ASTRO_IMAGE_="([^"]+)"/g,
	)) {
		const props = JSON.parse(
			encoded
				.replace(/&(?:#x22|quot);/g, '"')
				.replace(/&(?:#x27|apos);/g, "'")
				.replace(/&(?:amp|#x26|#38);/g, "&"),
		);
		const sourceURL = new URL(props.src, fileURL).href;
		const asset = Object.entries(images).find(
			([path]) => new URL(path, import.meta.url).href === sourceURL,
		)?.[1];
		if (!asset)
			throw Error(`Local image is not indexed for preview: ${props.src}`);
		const { index, ...attributes } = props;
		const output = await getImage({ ...attributes, src: asset });
		const attrs = {
			...output.attributes,
			src: output.src,
			...(output.srcSet.values.length
				? { srcset: output.srcSet.attribute }
				: {}),
		};
		resolved.set(
			full,
			Object.entries(attrs)
				.filter(([, value]) => value != null)
				.map(
					([key, value]) =>
						`${key}="${String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;")}"`,
				)
				.join(" "),
		);
	}
	return result.code.replace(
		/__ASTRO_IMAGE_="([^"]+)"/g,
		(full) => resolved.get(full) ?? full,
	);
}
