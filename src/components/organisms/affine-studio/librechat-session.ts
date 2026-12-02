import { url } from "@utils/url-utils";

export async function ensureLibreChatSession(
	signal: AbortSignal,
): Promise<boolean> {
	try {
		const response = await fetch(url("/__studio/ai-session/"), {
			method: "POST",
			cache: "no-store",
			headers: { "X-Inkbloom-AI-Session": "1" },
			signal,
		});
		await response.body?.cancel();
		return response.ok;
	} catch {
		return false;
	}
}
