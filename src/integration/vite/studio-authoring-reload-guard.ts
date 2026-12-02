import type { Plugin } from "vite";

const ANNOUNCE_EVENT = "inkbloom:studio-authoring";

/**
 * Astro invalidates its content data store after a Markdown write and asks
 * every browser to fully reload. The writing desk already synchronizes the
 * edited file and preview in place, so a reload only destroys editor and chat
 * state. The guard is enabled by the authoring page over Vite's official HMR
 * custom-event channel and drops only the resulting full-reload broadcast.
 *
 * SSR/content invalidation still runs normally: the file watcher, module graph
 * and preview endpoint are untouched.
 */
export function inkbloomStudioAuthoringReloadGuard(): Plugin {
	return {
		name: "inkbloom:studio-authoring-reload-guard",
		apply: "serve",
		configureServer(server) {
			const hot = server.environments.client.hot;
			const authoringClients = new Set<unknown>();
			const send = hot.send.bind(hot);

			(hot as unknown as { send: (payload: unknown) => unknown }).send = (
				payload: unknown,
			) => {
				if (
					typeof payload === "object" &&
					payload != null &&
					(payload as { type?: unknown }).type === "full-reload" &&
					authoringClients.size > 0
				) {
					return;
				}
				return send(payload as never);
			};

			hot.on(ANNOUNCE_EVENT, (payload: unknown, client: unknown) => {
				const active =
					payload != null &&
					typeof payload === "object" &&
					(payload as { active?: unknown }).active === true;
				if (active) authoringClients.add(client);
				else authoringClients.delete(client);
			});
			hot.on("vite:client:disconnect", (_payload, client) => {
				authoringClients.delete(client);
			});
		},
	};
}
