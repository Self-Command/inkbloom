import { request as httpRequest } from "node:http";
import { expect, test } from "@playwright/test";

function statusWithHost(path: string, host: string): Promise<number> {
	return new Promise((resolve, reject) => {
		const request = httpRequest(
			{
				hostname: "127.0.0.1",
				port: 4321,
				path,
				method: "GET",
				headers: { Host: host },
			},
			(response) => {
				response.resume();
				response.on("end", () => resolve(response.statusCode ?? 0));
			},
		);
		request.on("error", reject);
		request.end();
	});
}

test.describe("authoring security boundaries", () => {
	test("preview CSP blocks authored scripts and event handlers while keeping native scripts trusted", async ({
		page,
	}) => {
		const payload = [
			"# Security boundary",
			"",
			"<script>parent.__inkbloomPreviewEscaped = true;</script>",
			'<img src="x" onerror="parent.__inkbloomImageEscaped = true">',
		].join("\n");
		await page.goto("/studio/write/?new=1", {
			waitUntil: "domcontentloaded",
		});
		const result = await page.evaluate(async (markdown) => {
			const response = await fetch("/__studio/preview/", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					markdown,
					title: "Security",
					format: "markdown",
					presentation: "document",
					documentId: "security",
				}),
			});
			const { html } = (await response.json()) as { html: string };
			window.__inkbloomPreviewEscaped = false;
			window.__inkbloomImageEscaped = false;
			const frame = document.createElement("iframe");
			frame.id = "security-preview";
			frame.sandbox = "allow-scripts allow-same-origin";
			frame.srcdoc = html;
			document.body.append(frame);
			await new Promise((resolve) => setTimeout(resolve, 1200));
			const nonce = /script-src 'nonce-([^']+)'/.exec(html)?.[1];
			return {
				status: response.status,
				hasCsp: html.includes('http-equiv="Content-Security-Policy"'),
				hasNonce: Boolean(nonce),
				scriptRan: window.__inkbloomPreviewEscaped,
				imageRan: window.__inkbloomImageEscaped,
			};
		}, payload);
		expect(result).toEqual({
			status: 200,
			hasCsp: true,
			hasNonce: true,
			scriptRan: false,
			imageRan: false,
		});
	});

	test("raw SVG files cannot execute script in the authoring origin", async ({
		request,
	}) => {
		const response = await request.get(
			"/__studio/repository/?path=tools%2Flibrechat%2Fclient%2Fpublic%2Fassets%2Flogo.svg&raw=1",
		);
		expect(response.ok()).toBeTruthy();
		expect(response.headers()["content-type"]).toContain("image/svg+xml");
		expect(response.headers()["x-content-type-options"]).toBe("nosniff");
		expect(response.headers()["content-security-policy"]).toContain("sandbox");
	});

	test("DNS-rebinding style non-loopback Host headers are rejected", async () => {
		const path =
			"/__studio/repository/?path=tools%2Flibrechat%2Fclient%2Fpublic%2Fassets%2Flogo.svg&raw=1";
		expect(await statusWithHost(path, "attacker.example")).toBe(403);
		expect(await statusWithHost(path, "127.0.0.1:4321")).toBe(200);
	});

	test("retired Chat UI bridge is no longer mounted", async ({ page, request }) => {
		await page.goto("/studio/write/", { waitUntil: "domcontentloaded" });
		const origin = new URL(page.url()).origin;
		const retired = await request.post(
			`${origin}/__studio/chatui/v1/chat/completions`,
			{
				headers: {
					"Content-Type": "application/json",
				},
				data: { model: "unused", messages: [] },
			},
		);
		expect(retired.status()).toBeGreaterThanOrEqual(400);
	});

	test("LibreChat may only be framed by the local authoring origin", async ({
		request,
	}) => {
		const response = await request.get("http://127.0.0.1:3080/");
		expect(response.ok()).toBeTruthy();
		const csp = response.headers()["content-security-policy"] ?? "";
		expect(csp).toContain("frame-ancestors");
		expect(csp).toContain("http://127.0.0.1:4321");
		expect(csp).not.toContain("*");
		expect(response.headers()["x-frame-options"]).toBeFalsy();
	});
});

declare global {
	interface Window {
		__inkbloomPreviewEscaped: boolean;
		__inkbloomImageEscaped: boolean;
	}
}
