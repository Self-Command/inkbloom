import { expect, type Page, test } from "@playwright/test";
import {
	type SiteConfigFileState,
	siteConfigDomainDefinitions,
} from "../../src/components/organisms/affine-studio/site-config-model";

const domains: SiteConfigFileState[] = siteConfigDomainDefinitions.map(
	(definition) => ({
		id: definition.id,
		path: definition.path,
		present: definition.id === "site" || definition.id === "profile",
		hash: "a".repeat(64),
	}),
);

async function openSettings(page: Page) {
	await page.goto("/studio/settings/", { waitUntil: "domcontentloaded" });
	await expect(page.locator('[data-settings-ready="true"]')).toBeVisible();
}

test.describe("Site configuration settings", () => {
	test.beforeEach(async ({ page }) => {
		page.on("dialog", (dialog) => void dialog.accept());
		await page.route(/\/__studio\/config\/$/, async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({ domains }),
			});
		});
	});

	test("exposes every structured configuration section and saves a minimal patch", async ({
		page,
	}) => {
		let posted: {
			domain?: string;
			expectedHash?: string;
			patch?: Record<string, unknown>;
		} = {};
		await page.route(/\/__studio\/config\/write$/, async (route) => {
			posted = route.request().postDataJSON();
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					id: posted.domain,
					path: "config/site.yaml",
					present: true,
					hash: "b".repeat(64),
					synced: true,
				}),
			});
		});

		await openSettings(page);
		for (const section of [
			"appearance",
			"site",
			"profile",
			"navigation",
			"sidebar",
			"announcement",
			"comments",
			"music",
			"article",
			"postList",
			"license",
			"permalink",
			"footer",
			"pages",
			"interactions",
			"llms",
			"umami",
			"publishing",
			"modules",
		])
			await expect(
				page.locator(`[data-settings-section="${section}"]`),
			).toBeVisible();

		await page.locator('[data-settings-section="site"]').click();
		await expect(page.locator(".ahs-config-source-line")).toContainText(
			"config/site.yaml",
		);
		const title = page.getByLabel("站点标题", { exact: true });
		await title.fill("SpaceDo Studio");
		await expect(page.getByRole("button", { name: "保存配置" })).toBeEnabled();
		await page.getByRole("button", { name: "保存配置" }).click();
		await expect(page.getByText("已保存并同步", { exact: true })).toBeVisible();
		expect(posted.domain).toBe("site");
		expect(posted.expectedHash).toBe("a".repeat(64));
		expect(posted.patch).toMatchObject({ title: "SpaceDo Studio" });
	});

	test("profile, navigation, comments and music render their real editors", async ({
		page,
	}) => {
		await openSettings(page);

		await page.locator('[data-settings-section="profile"]').click();
		await expect(
			page.getByLabel("名称", { exact: true }).first(),
		).toBeVisible();
		await page.getByRole("button", { name: "新增链接" }).click();
		await expect(page.locator(".ahs-array-row")).not.toHaveCount(0);

		await page.locator('[data-settings-section="navigation"]').click();
		await page.getByRole("button", { name: "新增导航项" }).click();
		await expect(
			page.getByRole("button", { name: "新增子项" }).last(),
		).toBeVisible();

		await page.locator('[data-settings-section="comments"]').click();
		await page.getByLabel("评论服务", { exact: true }).selectOption("giscus");
		await expect(
			page.getByLabel("GitHub 仓库（owner/repo）", { exact: true }),
		).toBeVisible();
		await expect(page.getByLabel("分类 ID", { exact: true })).toBeVisible();

		await page.locator('[data-settings-section="music"]').click();
		await page
			.getByLabel("数据源", { exact: true })
			.first()
			.selectOption("meting");
		await expect(
			page.getByLabel("歌单 / 资源 ID", { exact: true }),
		).toBeVisible();
	});

	test("article, list, license, permalink and footer editors expose real controls", async ({
		page,
	}) => {
		await openSettings(page);

		await page.locator('[data-settings-section="article"]').click();
		await expect(
			page.getByLabel("最少间隔天数", { exact: true }),
		).toBeVisible();
		await expect(
			page.getByLabel("相关文章数量", { exact: true }),
		).toBeVisible();
		await expect(page.getByLabel("启用分享", { exact: true })).toBeVisible();

		await page.locator('[data-settings-section="postList"]').click();
		await expect(page.getByLabel("每页文章数", { exact: true })).toBeVisible();
		await expect(page.getByLabel("布局模式", { exact: true })).toBeVisible();

		await page.locator('[data-settings-section="license"]').click();
		await expect(page.getByLabel("许可证名称", { exact: true })).toBeVisible();
		await expect(page.getByLabel("许可证地址", { exact: true })).toBeVisible();

		await page.locator('[data-settings-section="permalink"]').click();
		const format = page.getByLabel("链接格式", { exact: true });
		await format.fill("../%postname%");
		await expect(
			page.locator('.ahs-permalink-preview[data-valid="false"]'),
		).toBeVisible();
		await format.fill("%year%/%monthnum%/%day%/%postname%");
		await expect(page.locator(".ahs-permalink-preview code")).toHaveText(
			"/2026/11/30/shirone-guide/",
		);

		await page.locator('[data-settings-section="footer"]').click();
		await expect(
			page.getByLabel("注入自定义页脚 HTML", { exact: true }),
		).toBeVisible();
		await expect(
			page.getByText("页脚 HTML 预览", { exact: true }),
		).toBeVisible();
		await expect(page.locator(".ahs-config-preview")).toContainText(
			"自定义的页脚 HTML",
		);
	});

	test("settings remain usable at 390px and follow ShiRone dark tokens", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await openSettings(page);
		await expect(page.locator(".ahs-settings-nav")).toBeVisible();
		await page.locator('[data-settings-section="sidebar"]').click();
		await expect(page.locator(".ahs-field-grid").first()).toBeVisible();
		await page.locator(".as-header-actions select").selectOption("dark");
		await expect(page.locator("html")).toHaveClass(/dark/);
		await expect
			.poll(() =>
				page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
			)
			.toBe(true);
	});

	test("advanced page, interaction, LLM and analytics editors expose real controls", async ({
		page,
	}) => {
		const reactKeyWarnings: string[] = [];
		page.on("console", (message) => {
			if (message.type() === "error" && message.text().includes('unique "key"'))
				reactKeyWarnings.push(message.text());
		});
		await openSettings(page);

		await page.locator('[data-settings-section="pages"]').click();
		await expect(page.locator("[data-page-config]")).toHaveCount(11);
		await page.locator('[data-page-config="projects"]').click();
		await expect(page.getByRole("button", { name: "新增分类" })).toBeVisible();
		await expect(page.getByLabel("页面标题", { exact: true })).toBeVisible();

		await page.locator('[data-settings-section="interactions"]').click();
		await expect(page.locator("[data-interaction-config]")).toHaveCount(5);
		await expect(page.getByRole("button", { name: "新增动作" })).toBeVisible();
		await page.locator('[data-interaction-config="contextMenu"]').click();
		await expect(page.getByRole("button", { name: "复制选区" })).toBeVisible();
		await page.locator('[data-interaction-config="font"]').click();
		await expect(page.getByLabel("字体模式", { exact: true })).toBeVisible();

		await page.locator('[data-settings-section="llms"]').click();
		await expect(
			page.getByLabel("启用 llms.txt", { exact: true }),
		).toBeVisible();
		await expect(
			page.getByRole("heading", { name: "核心页面", exact: true }),
		).toBeVisible();

		await page.locator('[data-settings-section="umami"]').click();
		await expect(page.getByLabel("分享页地址", { exact: true })).toBeVisible();
		await expect(
			page.getByText("访问统计会传输访客数据", { exact: false }),
		).toBeVisible();
		expect(reactKeyWarnings).toEqual([]);
	});

	test("configuration writes stay same-origin, hash-protected and read-only on conflict", async ({
		page,
		request,
	}) => {
		await openSettings(page);
		const origin = new URL(page.url()).origin;
		const hostile = await request.post(`${origin}/__studio/config/write`, {
			headers: {
				Origin: "https://attacker.example",
				"Content-Type": "application/json",
			},
			data: {
				domain: "site",
				patch: { title: "Hostile" },
				expectedHash: "0".repeat(64),
			},
		});
		expect(hostile.status()).toBe(403);

		const stale = await request.post(`${origin}/__studio/config/write`, {
			headers: {
				Origin: origin,
				"Content-Type": "application/json",
			},
			data: {
				domain: "site",
				patch: { title: "Stale test value" },
				expectedHash: "0".repeat(64),
			},
		});
		expect(stale.status()).toBe(409);
	});
});
