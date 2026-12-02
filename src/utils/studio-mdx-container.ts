import * as mdxRenderer from "@astrojs/mdx/server.js";
import reactRenderer from "@astrojs/react/server.js";
import svelteRenderer from "@astrojs/svelte/server.js";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
export async function renderMdxComponent(
	component: Parameters<
		Awaited<ReturnType<typeof AstroContainer.create>>["renderToString"]
	>[0],
	resolve: (id: string) => Promise<string>,
): Promise<string> {
	const container = await AstroContainer.create({ resolve });
	container.addServerRenderer({ name: "astro:jsx", renderer: mdxRenderer });
	container.addServerRenderer({
		name: "@astrojs/svelte",
		renderer: svelteRenderer,
	});
	container.addServerRenderer({
		name: "@astrojs/react",
		renderer: reactRenderer,
	});
	container.addClientRenderer({
		name: "@astrojs/svelte",
		entrypoint: "/@id/@astrojs/svelte/client.js",
	});
	container.addClientRenderer({
		name: "@astrojs/react",
		entrypoint: "/@id/@astrojs/react/client.js",
	});
	return container.renderToString(component, {
		request: new Request("http://localhost/studio/preview/"),
	});
}
