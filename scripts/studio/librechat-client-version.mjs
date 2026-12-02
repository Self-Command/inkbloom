import { readFile } from "node:fs/promises";

const ENTRY_PATTERN =
	/<script\b[^>]*\bsrc=["'](?:\.?\/)?(assets\/index\.[^"'?#]+\.js)(?:\?[^"']*)?["']/i;

export function clientEntryPoint(html) {
	return ENTRY_PATTERN.exec(html)?.[1] ?? null;
}

export async function readIndexEntryPoint(path) {
	const entry = clientEntryPoint(await readFile(path, "utf8"));
	if (!entry) {
		throw new Error(`No client entry point found in ${path}`);
	}
	return entry;
}

export async function readRunningEntryPoint(origin, timeoutMs = 3_000) {
	try {
		const response = await fetch(origin, {
			cache: "no-store",
			headers: { "accept-encoding": "identity" },
			signal: AbortSignal.timeout(timeoutMs),
		});
		if (!response.ok) {
			return { reachable: true, status: response.status, entry: null };
		}
		return {
			reachable: true,
			status: response.status,
			entry: clientEntryPoint(await response.text()),
		};
	} catch {
		return { reachable: false, status: null, entry: null };
	}
}
