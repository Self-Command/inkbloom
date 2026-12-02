import { createHash } from "node:crypto";
import { join } from "node:path";
import type { Plugin, ViteDevServer } from "vite";

const modules = new Map<string, string>();
/** In-memory sources go through the project's existing Astro+MDX transforms;
 * no alternate MDX compiler and no temporary source files are introduced. */
export function studioMdxPreviewPlugin(): Plugin {
	return {
		name: "inkbloom:studio-mdx-preview",
		enforce: "pre",
		resolveId(id) {
			if (modules.has(id)) return id;
		},
		load(id) {
			return modules.get(id);
		},
	};
}
export async function renderStudioMdx(
	server: ViteDevServer,
	packageSrc: string,
	source: string,
	scriptNonce?: string,
): Promise<string> {
	const id = createHash("sha256").update(source).digest("hex").slice(0, 20);
	const mdxPath = join(
		packageSrc,
		"pages/studio/__virtual",
		`${id}.mdx`,
	).replaceAll("\\", "/");
	const wrapperPath = join(
		packageSrc,
		"pages/studio/__virtual",
		`${id}.astro`,
	).replaceAll("\\", "/");
	modules.set(mdxPath, source);
	modules.set(
		wrapperPath,
		`---\nimport Content from ${JSON.stringify(mdxPath)};\n---\n<Content />`,
	);
	// Bound the in-memory source cache when a document is edited repeatedly.
	if (modules.size > 240) {
		for (const key of [...modules.keys()].slice(0, 80)) modules.delete(key);
	}
	const component = await server.ssrLoadModule(wrapperPath);
	const runtime = await server.ssrLoadModule(
		join(packageSrc, "utils/studio-mdx-container.ts").replaceAll("\\", "/"),
	);
	const browserResolve = async (specifier: string): Promise<string> => {
		if (
			specifier.startsWith("/@id/") ||
			specifier.startsWith("/@fs/") ||
			specifier.startsWith("/src/")
		)
			return specifier;
		if (specifier.startsWith("astro:")) return `/@id/${specifier}`;
		const resolved = await server.pluginContainer.resolveId(specifier, mdxPath);
		const path = resolved?.id ?? specifier;
		if (path.startsWith("\0")) return `/@id/__x00__${path.slice(1)}`;
		if (/^(?:[A-Za-z]:[\\/]|\/)/.test(path))
			return `/@fs/${path.replaceAll("\\", "/")}`;
		return `/@id/${path}`;
	};
	let html = await runtime.renderMdxComponent(
		component.default,
		browserResolve,
	);
	// A static Svelte/React component still needs the styles normally attached
	// by Astro's complete page graph. Client-module imports let the same Vite
	// framework plugin attach its own CSS without mounting another component.
	const imports = [
		...source.matchAll(/\bfrom\s*["']([^"']+\.(?:svelte|astro|tsx))["']/g),
	].map((match) => match[1]);
	const nonceAttribute = scriptNonce
		? ` nonce="${scriptNonce.replaceAll('"', "")}"`
		: "";
	for (const specifier of new Set(imports)) {
		const path = await browserResolve(specifier);
		if (specifier.endsWith(".svelte") || specifier.endsWith(".tsx"))
			html += `<script type="module" src="${path}"${nonceAttribute}></script>`;
		else if (specifier.endsWith(".astro")) {
			const transformed = await server.transformRequest(path);
			for (const match of transformed?.code.matchAll(
				/import\s*["']([^"']*type=style[^"']*)["']/g,
			) ?? [])
				html += `<script type="module" src="${match[1]}"${nonceAttribute}></script>`;
		}
	}
	return html;
}
