import { expect, test } from "@playwright/test";

test.use({ trace: "off" });

type ReasoningCapabilities = {
	capabilities: Record<
		string,
		Record<string, { efforts: string[]; defaultEffort?: string }>
	>;
};

const effortLabels: Record<string, string> = {
	low: "低",
	high: "高",
	max: "最大值",
};

test.describe("Inkbloom AI composer controls", () => {
	test.describe.configure({ timeout: 90_000 });

	test("offers the native model selector and reasoning control", async ({
		page,
	}) => {
		let capabilities: ReasoningCapabilities | undefined;
		let submitted:
			| { reasoningOverride?: { key: string; value: string } }
			| undefined;
		page.on("response", async (response) => {
			if (response.url().includes("reasoning-capabilities?endpoint=DeepSeek")) {
				capabilities = (await response.json()) as ReasoningCapabilities;
			}
		});
		await page.route("**/studio/ai-app/api/agents/chat/**", async (route) => {
			const request = route.request();
			if (
				request.method() === "POST" &&
				new URL(request.url()).pathname.endsWith("/chat/agents")
			) {
				submitted = request.postDataJSON() as typeof submitted;
				await route.abort();
				return;
			}
			await route.continue();
		});
		await page.goto("/studio/ai/", { waitUntil: "domcontentloaded" });
		const chat = page.frameLocator(".as-librechat-host > iframe");
		const input = chat.locator('textarea[aria-label="消息输入"]');
		await expect(input).toBeVisible({
			timeout: 60_000,
		});

		const model = chat.locator('[data-testid="model-selector-button"]');
		await expect(model).toBeVisible();
		await model.click();
		const group = chat.getByRole("option", { name: "Inkbloom" });
		await expect(group).toBeVisible();
		await group.click();
		await expect(
			chat.getByText("快速写作", { exact: true }).last(),
		).toBeVisible();
		await expect(
			chat.getByText("深度写作", { exact: true }).last(),
		).toBeVisible();
		await chat.getByText("深度写作", { exact: true }).last().click();
		await expect(model).toContainText("深度写作");

		const thinking = chat.locator('[data-testid="composer-thinking-button"]');
		await expect(thinking).toBeVisible();
		await expect.poll(() => capabilities).toBeDefined();
		const selected = capabilities?.capabilities.DeepSeek["deepseek-v4-pro"];
		expect(selected?.defaultEffort).toBeDefined();
		const expectedDefault = effortLabels[selected?.defaultEffort ?? ""];
		expect(expectedDefault).toBeDefined();
		await expect(thinking).toHaveAttribute(
			"aria-label",
			`思考：${expectedDefault}`,
		);

		await thinking.click();
		const levels = chat.getByRole("radiogroup", { name: "思考中" });
		const radios = levels.getByRole("radio");
		await expect(radios).toHaveCount(selected?.efforts.length ?? 0);
		const labels = await radios.evaluateAll((elements) =>
			elements.map((element) => element.getAttribute("aria-label")),
		);
		expect(labels).toEqual(
			selected?.efforts.map((effort) => effortLabels[effort] ?? effort),
		);
		await expect(
			levels.getByRole("radio", { name: expectedDefault, exact: true }),
		).toHaveAttribute("aria-checked", "true");

		await levels.getByRole("radio", { name: "低", exact: true }).click();
		await expect(thinking).toHaveAttribute("aria-label", "思考：低");
		await input.fill("只回复 ok。");
		await input.press("Enter");
		await expect.poll(() => submitted).toBeDefined();
		expect(submitted?.reasoningOverride).toEqual({
			key: "reasoning_effort",
			value: "low",
		});
	});

	test("replaces effort options and the default when the model changes", async ({
		page,
	}) => {
		await page.route(
			/\/api\/endpoints\/reasoning-capabilities\?endpoint=DeepSeek$/,
			async (route) => {
				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify({
						capabilities: {
							DeepSeek: {
								"deepseek-flash": {
									efforts: ["low"],
									defaultEffort: "low",
								},
								"deepseek-v4-pro": {
									efforts: ["medium", "max"],
									defaultEffort: "max",
								},
							},
						},
						expiresInMs: 600_000,
					}),
				});
			},
		);
		await page.goto("/studio/ai/", { waitUntil: "domcontentloaded" });
		const chat = page.frameLocator(".as-librechat-host > iframe");
		await expect(chat.locator('textarea[aria-label="消息输入"]')).toBeVisible({
			timeout: 60_000,
		});
		const thinking = chat.locator('[data-testid="composer-thinking-button"]');
		await expect(thinking).toHaveAttribute("aria-label", "思考：低");

		await thinking.click();
		const flashLevels = chat.getByRole("radiogroup", { name: "思考中" });
		await expect(flashLevels.getByRole("radio")).toHaveCount(1);
		await expect(
			flashLevels.getByRole("radio", { name: "低", exact: true }),
		).toHaveAttribute("aria-checked", "true");

		const model = chat.locator('[data-testid="model-selector-button"]');
		await model.click();
		const group = chat.getByRole("option", { name: "Inkbloom" });
		await expect(group).toBeVisible();
		await group.click();
		await chat.getByText("深度写作", { exact: true }).last().click();

		await expect(thinking).toHaveAttribute("aria-label", "思考：最大值");
		await thinking.click();
		const proLevels = chat.getByRole("radiogroup", { name: "思考中" });
		const labels = await proLevels
			.getByRole("radio")
			.evaluateAll((elements) =>
				elements.map((element) => element.getAttribute("aria-label")),
			);
		expect(labels).toEqual(["中", "最大值"]);
		await expect(
			proLevels.getByRole("radio", { name: "最大值", exact: true }),
		).toHaveAttribute("aria-checked", "true");
	});
});
