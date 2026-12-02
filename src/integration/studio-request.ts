const loopbackHostnames = new Set(["127.0.0.1", "::1", "[::1]", "localhost"]);
export interface StudioRequestLike {
	headers: {
		host?: string;
		origin?: string;
	};
}

function hostnameFromAuthority(authority: string): string | null {
	try {
		return new URL(`http://${authority}`).hostname.toLowerCase();
	} catch {
		return null;
	}
}

export function isLoopbackStudioRequest(req: StudioRequestLike): boolean {
	const hostname = hostnameFromAuthority(req.headers.host ?? "");
	return hostname !== null && loopbackHostnames.has(hostname);
}

export function isSameLoopbackOrigin(
	req: StudioRequestLike,
	origin: string | undefined,
): boolean {
	if (!origin) return true;
	try {
		const parsed = new URL(origin);
		return (
			loopbackHostnames.has(parsed.hostname.toLowerCase()) &&
			parsed.host === req.headers.host
		);
	} catch {
		return false;
	}
}
