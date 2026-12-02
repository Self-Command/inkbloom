import {
	createServer,
	type IncomingMessage,
	type ServerResponse,
} from "node:http";
import { expect, test } from "@playwright/test";
import { registerStudioAiStatus } from "../../src/integration/studio-ai-status.ts";

test.use({ trace: "off" });

test.describe("LibreChat Studio integration", () => {
	test.describe.configure({ timeout: 60_000 });
	test.beforeEach(async ({ page }) => {
		await page.route("**/__studio/ai-status/", async (route) => {
			await route.fulfill({
				contentType: "application/json",
				body: JSON.stringify({
					reachable: true,
					target: "http://127.0.0.1:3080",
					checkedAt: new Date().toISOString(),
					startCommand: "pnpm studio:ai",
				}),
			});
		});
	});
	test("preflight middleware reports readiness without private configuration", async () => {
		let path = "";
		let handler:
			| ((
					req: IncomingMessage,
					res: ServerResponse,
					next: () => void,
			  ) => void | Promise<void>)
			| undefined;
		registerStudioAiStatus({
			config: { base: "" },
			middlewares: {
				use(registeredPath: string, registeredHandler: typeof handler) {
					path = registeredPath;
					handler = registeredHandler;
				},
			},
		} as unknown as Parameters<typeof registerStudioAiStatus>[0]);
		expect(path).toBe("/__studio/ai-status/");
		expect(typeof handler).toBe("function");
		const server = createServer((req, res) =>
			handler?.(req, res, () => {
				res.statusCode = 404;
				res.end();
			}),
		);
		await new Promise<void>((resolve) =>
			server.listen(0, "127.0.0.1", resolve),
		);
		const address = server.address();
		if (!address || typeof address === "string")
			throw new Error("Preflight test server did not bind");
		try {
			const response = await fetch(
				`http://127.0.0.1:${address.port}/__studio/ai-status/`,
			);
			expect(response.ok).toBeTruthy();
			const payload = (await response.json()) as Record<string, unknown>;
			expect(typeof payload.reachable).toBe("boolean");
			expect(payload.target).toBe("http://127.0.0.1:3080");
			expect(payload.startCommand).toBe("pnpm studio:ai");
			expect(typeof payload.checkedAt).toBe("string");
			const serialized = JSON.stringify(payload);
			expect(serialized).not.toMatch(/apiKey|DEEPSEEK|password|jwt/i);
		} finally {
			await new Promise<void>((resolve, reject) =>
				server.close((error) => (error ? reject(error) : resolve())),
			);
		}
	});

	test("full-screen AI explains an unavailable service and recovers on retry", async ({
		page,
	}) => {
		let reachable = false;
		let sessionReady = false;
		await page.route("**/__studio/ai-session/", async (route) => {
			if (sessionReady) {
				await route.continue();
				return;
			}
			await route.fulfill({
				status: 503,
				contentType: "application/json",
				body: JSON.stringify({
					authenticated: false,
					error: "无法建立本地 AI 会话",
				}),
			});
		});
		await page.route("**/__studio/ai-status/", async (route) => {
			await route.fulfill({
				contentType: "application/json",
				body: JSON.stringify({
					reachable,
					target: "http://127.0.0.1:3080",
					checkedAt: new Date().toISOString(),
					startCommand: "pnpm studio:ai",
				}),
			});
		});
		await page.goto("/studio/ai/", { waitUntil: "domcontentloaded" });
		const state = page.getByTestId("as-librechat-service-state");
		await expect(state).toBeVisible();
		await expect(state).toContainText("AI 工作区未启动");
		await expect(state).toContainText("pnpm studio:ai");
		await expect(page.locator(".as-librechat-host > iframe")).toHaveCount(0);
		reachable = true;
		sessionReady = true;
		await state.getByRole("button", { name: "重新检测" }).click();
		await expect(page.locator(".as-librechat-host > iframe")).toBeVisible({
			timeout: 30_000,
		});
	});

	test("writing AI panel uses the same preflight without losing the editor", async ({
		page,
	}) => {
		await page.route("**/__studio/ai-session/", async (route) => {
			await route.fulfill({
				status: 503,
				contentType: "application/json",
				body: JSON.stringify({
					authenticated: false,
					error: "无法建立本地 AI 会话",
				}),
			});
		});
		await page.route("**/__studio/ai-status/", async (route) => {
			await route.fulfill({
				contentType: "application/json",
				body: JSON.stringify({
					reachable: false,
					target: "http://127.0.0.1:3080",
					checkedAt: new Date().toISOString(),
					startCommand: "pnpm studio:ai",
				}),
			});
		});
		await page.goto("/studio/write/?doc=guide", {
			waitUntil: "domcontentloaded",
		});
		await page.waitForTimeout(1_000);
		await page.getByTestId("as-chat-toggle").click();
		const panel = page.locator(".as-librechat-panel");
		await expect(panel.getByTestId("as-librechat-service-state")).toBeVisible();
		await expect(panel).toContainText("AI 侧栏未启动");
		await expect(panel).toContainText("pnpm studio:ai");
		await expect(panel.locator("iframe")).toHaveCount(0);
		await expect(page.getByTestId("affine-markdown-editor")).toBeVisible();
	});

	test("full-screen AI keeps the host language and theme tokens", async ({
		page,
	}) => {
		await page.goto("/studio/ai/", { waitUntil: "domcontentloaded" });
		const iframe = page.locator(".as-librechat-host > iframe");
		await expect(iframe).toBeVisible();
		const html = page
			.frameLocator(".as-librechat-host > iframe")
			.locator("html");
		await expect(html).toHaveAttribute("lang", "zh-Hans", {
			timeout: 30_000,
		});
		await expect(html).toHaveAttribute("data-inkbloom-embedded", "true", {
			timeout: 30_000,
		});
		const tokens = await html.evaluate(() => {
			const root = getComputedStyle(document.documentElement);
			return {
				surface: root.getPropertyValue("--surface-primary").trim(),
				text: root.getPropertyValue("--text-primary").trim(),
				font: getComputedStyle(document.body).fontFamily,
			};
		});
		expect(tokens.surface).not.toBe("");
		expect(tokens.text).not.toBe("");
		expect(tokens.surface).not.toBe(tokens.text);
		expect(tokens.font).toMatch(/Outfit|Yozai|ui-sans-serif/i);
		const box = await iframe.boundingBox();
		expect(box?.width).toBeGreaterThanOrEqual(1_200);
		expect(box?.height).toBeGreaterThanOrEqual(800);
	});

	test("local session bridge opens the AI workspace without a login screen", async ({
		page,
	}) => {
		await page.goto("/studio/ai/", { waitUntil: "domcontentloaded" });
		const iframe = page.locator(".as-librechat-host > iframe");
		await expect(iframe).toBeVisible({ timeout: 30_000 });
		const chat = page.frameLocator(".as-librechat-host > iframe");
		await expect(chat.locator('textarea[aria-label="消息输入"]')).toBeVisible({
			timeout: 45_000,
		});
		await expect(chat.locator("form#login-form")).toHaveCount(0);
		await expect(chat.locator("text=欢迎回来")).toHaveCount(0);

		await page.goto("/studio/write/?doc=guide", {
			waitUntil: "domcontentloaded",
		});
		await expect(page.getByTestId("affine-markdown-editor")).toBeVisible();
		const sidePanel = page.locator(".as-librechat-panel");
		await expect
			.poll(
				async () => {
					if (await sidePanel.isVisible().catch(() => false)) return true;
					await page.getByTestId("as-chat-toggle").click();
					return sidePanel.isVisible().catch(() => false);
				},
				{ timeout: 15_000 },
			)
			.toBe(true);
		await expect(sidePanel.locator("iframe")).toBeVisible({ timeout: 30_000 });
		const sideChat = page.frameLocator(".as-librechat-panel > iframe");
		await expect(
			sideChat.locator('textarea[aria-label="消息输入"]'),
		).toBeVisible({
			timeout: 45_000,
		});
	});

	test("host dark mode reaches LibreChat", async ({ page }) => {
		await page.addInitScript(() => localStorage.setItem("theme", "dark"));
		await page.goto("/studio/ai/", { waitUntil: "domcontentloaded" });
		const html = page
			.frameLocator(".as-librechat-host > iframe")
			.locator("html");
		await expect(html).toHaveClass(/dark/, { timeout: 30_000 });
		const colors = await html.evaluate(() => {
			const root = getComputedStyle(document.documentElement);
			return {
				surface: root.getPropertyValue("--surface-primary").trim(),
				text: root.getPropertyValue("--text-primary").trim(),
			};
		});
		expect(colors.surface).not.toBe("255 255 255");
		expect(colors.text).not.toBe("33 33 33");
	});

	test("mobile welcome wraps without horizontal clipping", async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.addInitScript(() =>
			localStorage.removeItem("inkbloom:librechat:route"),
		);
		await page.goto("/studio/ai/", { waitUntil: "domcontentloaded" });
		const chat = page.frameLocator(".as-librechat-host > iframe");
		await expect(chat.locator('textarea[aria-label="消息输入"]')).toBeVisible({
			timeout: 45_000,
		});
		const layout = await chat.locator("html").evaluate(() => {
			const heading = document.querySelector("p.split-parent");
			const rect = heading?.getBoundingClientRect();
			const composer = document
				.querySelector('textarea[aria-label="消息输入"]')
				?.closest("form")
				?.getBoundingClientRect();
			return {
				innerWidth: window.innerWidth,
				scrollWidth: document.documentElement.scrollWidth,
				heading: rect
					? {
							left: rect.left,
							right: rect.right,
							width: rect.width,
							height: rect.height,
						}
					: null,
				composerBottom: composer?.bottom ?? null,
			};
		});
		expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
		expect(layout.heading?.left ?? -1).toBeGreaterThanOrEqual(0);
		expect(
			layout.heading?.right ?? Number.POSITIVE_INFINITY,
		).toBeLessThanOrEqual(layout.innerWidth + 1);
		expect(layout.heading?.height ?? 0).toBeGreaterThan(32);
		expect(
			layout.composerBottom ?? Number.POSITIVE_INFINITY,
		).toBeLessThanOrEqual(845);
	});

	test("writing desk embeds the same native LibreChat workspace", async ({
		page,
	}) => {
		await page.goto("/studio/write/?doc=guide", {
			waitUntil: "domcontentloaded",
		});
		await page.waitForTimeout(1_000);
		await page.getByTestId("as-chat-toggle").click();
		const iframe = page.locator(".as-librechat-panel > iframe");
		await expect(iframe).toBeVisible({ timeout: 15_000 });
		const box = await iframe.boundingBox();
		expect(box?.width).toBeGreaterThan(360);
		expect(box?.height).toBeGreaterThan(500);
		await expect(page.locator(".as-chatui-frame")).toHaveCount(0);
	});

	test("stale local session cookies recover without showing login", async ({
		context,
		page,
	}) => {
		await context.addCookies([
			{
				name: "refreshToken",
				value: "expired-local-session",
				domain: "127.0.0.1",
				path: "/",
				httpOnly: true,
				sameSite: "Strict",
			},
		]);
		await page.goto("/studio/ai/", { waitUntil: "domcontentloaded" });
		const chat = page.frameLocator(".as-librechat-host > iframe");
		await expect(chat.locator('textarea[aria-label="消息输入"]')).toBeVisible({
			timeout: 45_000,
		});
		await expect(chat.locator("form#login-form")).toHaveCount(0);
		await expect(page.locator("form#login-form")).toHaveCount(0);
		await expect(chat.locator("text=欢迎回来")).toHaveCount(0);
	});

	test("writing AI receives the live document and editor selection", async ({
		page,
	}) => {
		await page.route("**/studio/ai-app/api/agents/chat/**", async (route) => {
			if (
				route.request().method() === "POST" &&
				new URL(route.request().url()).pathname.endsWith("/chat/agents")
			) {
				await route.abort();
				return;
			}
			await route.continue();
		});
		await page.goto("/studio/write/?doc=guide", {
			waitUntil: "domcontentloaded",
		});
		const editor = page.getByTestId("affine-markdown-editor");
		await expect(editor).toBeVisible();
		await page.getByTestId("as-chat-toggle").click();
		const chat = page.frameLocator(".as-librechat-panel > iframe");
		const input = chat.locator('textarea[aria-label="消息输入"]');
		await expect(input).toBeVisible({ timeout: 60_000 });
		await page.waitForTimeout(1_500);
		const newChat = chat
			.getByRole("link", { name: "新建对话" })
			.or(chat.getByRole("button", { name: "新建对话" }));
		if (await newChat.count()) {
			await newChat.first().click();
			await page.waitForTimeout(700);
		}

		await editor.click();
		await page.keyboard.press("Control+End");
		await page.keyboard.press("Enter");
		await page.keyboard.type("LIVE_CONTEXT_MATRIX_SENTINEL");
		await page.keyboard.press("Shift+Home");
		await page.waitForTimeout(700);

		const requestPromise = page.waitForRequest(
			(request) =>
				request.method() === "POST" &&
				new URL(request.url()).pathname.endsWith("/chat/agents") &&
				request.postData()?.includes("上下文矩阵探针") === true,
			{ timeout: 15_000 },
		);
		await input.fill("上下文矩阵探针：只回复 ok。");
		await input.press("Enter");
		const request = await requestPromise;
		const payload = request.postDataJSON() as {
			promptPrefix?: string;
			text?: string;
		};
		expect(payload.promptPrefix).toContain("[INKBLOOM_STUDIO_DOCUMENT_METADATA");
		expect(payload.promptPrefix).toContain("Inkbloom Authoring & Usage Guide");
		expect(payload.promptPrefix).toMatch(/"sourceHash":"[a-f0-9]{64}"/);
		expect(payload.promptPrefix).toContain("current-selection.md");
		expect(payload.promptPrefix).toContain("LIVE_CONTEXT_MATRIX_SENTINEL");
		expect(payload.text).toBe("上下文矩阵探针：只回复 ok。");
	});
});
