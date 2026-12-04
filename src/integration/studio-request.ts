const loopbackHostnames = new Set(["127.0.0.1", "::1", "[::1]", "localhost"]);

function trustedStudioOrigins(): URL[] {
	return String(process.env.INKBLOOM_STUDIO_TRUSTED_ORIGIN ?? "")
		.split(",")
		.map((value) => value.trim())
		.filter(Boolean)
		.flatMap((value) => {
			try {
				return [new URL(value)];
			} catch {
				return [];
			}
		});
}

function authorityMatches(host: string | undefined, origin: URL): boolean {
	return Boolean(host) && host?.toLowerCase() === origin.host.toLowerCase();
}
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
	if (hostname !== null && loopbackHostnames.has(hostname)) return true;
	return trustedStudioOrigins().some((origin) =>
		authorityMatches(req.headers.host, origin),
	);
}

export function isSameLoopbackOrigin(
	req: StudioRequestLike,
	origin: string | undefined,
): boolean {
	if (!origin) return true;
	try {
		const parsed = new URL(origin);
		if (
			loopbackHostnames.has(parsed.hostname.toLowerCase()) &&
			parsed.host === req.headers.host
		)
			return true;
		return trustedStudioOrigins().some(
			(trusted) =>
				parsed.origin === trusted.origin &&
				authorityMatches(req.headers.host, trusted),
		);
	} catch {
		return false;
	}
}
