import { unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

test.use({ trace: "off" });

test.describe("Inkbloom workspace approval UI", () => {
	test.describe.configure({ timeout: 120_000 });

	test("pending file creation shows native activity and a user-facing change summary", async ({
		page,
	}) => {
		const errors: string[] = [];
		page.on("pageerror", (error) => errors.push(error.message));
		await page.goto("/studio/write/?doc=guide", {
			waitUntil: "domcontentloaded",
		});
		await expect(page.getByTestId("affine-markdown-editor")).toBeVisible();
		await page.getByTestId("as-chat-toggle").click();

		const chat = page.frameLocator(".as-librechat-panel > iframe");
		const input = chat.locator('textarea[aria-label="消息输入"]');
		await expect(input).toBeVisible({ timeout: 90_000 });
		await page.waitForTimeout(1_200);

		const newChat = chat
			.getByRole("link", { name: "新建对话" })
			.or(chat.getByRole("button", { name: "新建对话" }));
		if (await newChat.count()) {
			await newChat.first().click();
			await page.waitForTimeout(600);
		}

		await input.fill(
			"创建一个临时文件 docs/approval-ui-review.md，内容为 # Test。只执行一次。",
		);
		await input.press("Enter");
		const approve = chat.getByRole("button", { name: "批准", exact: true }).first();
		await expect(approve).toBeVisible({ timeout: 90_000 });
		await page.waitForTimeout(500);

		const body = await chat.locator("body").innerText();
		const approvalSummary = chat
			.getByTestId("inkbloom-tool-approval-summary")
			.last();
		await expect(approvalSummary).toContainText("创建文件");
		await expect(approvalSummary).toContainText(
			"docs/approval-ui-review.md",
		);
		await expect(
			chat.getByText(
				/正在(理解你的需求|处理你的请求|准备修改建议|读取工作区内容)/,
			),
		).toHaveCount(0);
		expect(body).not.toContain("create_file_mcp_inkbloom-workspace");
		expect(body).not.toContain('"path"');
		expect(body).not.toContain('"content"');
		expect(body).toContain("创建文件");
		expect(body).toContain("docs/approval-ui-review.md");
		expect(body).toContain("# Test");
		expect(body).toContain("+1");

		const reject = chat.getByRole("button", { name: "拒绝", exact: true }).first();
		await reject.click();
		const rejectAndContinue = chat.getByRole("button", {
			name: "拒绝并继续",
			exact: true,
		});
		if (await rejectAndContinue.count()) {
			await rejectAndContinue.first().click();
		} else {
			const continueButton = chat
				.getByRole("button", { name: "继续", exact: true })
				.last();
			await expect(continueButton).toBeEnabled();
			await continueButton.click();
		}
		await expect(
			chat.getByRole("button", { name: "批准", exact: true }),
		).toHaveCount(0, { timeout: 30_000 });
		expect(errors).toEqual([]);
	});

	test("approving a content edit keeps navigation and the native conversation alive", async ({
		page,
	}) => {
		const slug = `approval-live-${Date.now()}`;
		const relativePath = `src/content/posts/${slug}.md`;
		const absolutePath = resolve(process.cwd(), relativePath);
		const originalToken = "ORIGINAL_APPROVAL_TOKEN";
		const approvedToken = "APPROVED_APPROVAL_TOKEN";
		await writeFile(
			absolutePath,
			`---\ntitle: "Approval live"\npublished: 2026-12-01\n---\n\n# Approval live\n\n${originalToken}\n`,
			"utf8",
		);
		const navigations: string[] = [];
		page.on("framenavigated", (frame) => {
			if (frame === page.mainFrame()) navigations.push(frame.url());
		});

		try {
			await page.goto(`/studio/write/?doc=${slug}`, {
				waitUntil: "domcontentloaded",
			});
			await expect(page.getByTestId("affine-markdown-editor")).toBeVisible();
			await page.getByTestId("as-chat-toggle").click();

			const iframe = page.locator(".as-librechat-panel > iframe");
			await expect(iframe).toBeVisible({ timeout: 60_000 });
			const chat = page.frameLocator(".as-librechat-panel > iframe");
			const input = chat.locator('textarea[aria-label="消息输入"]');
			await expect(input).toBeVisible({ timeout: 90_000 });
			await page.waitForTimeout(1_200);

			const newChat = chat
				.getByRole("link", { name: "新建对话" })
				.or(chat.getByRole("button", { name: "新建对话" }));
			if (await newChat.count()) {
				await newChat.first().click();
				await page.waitForTimeout(600);
			}

			await page.evaluate(() => {
				(window as Window & { __approvalGuardToken?: string })
					.__approvalGuardToken = "alive";
			});
			await chat.locator("html").evaluate(() => {
				(window as Window & { __approvalFrameToken?: string })
					.__approvalFrameToken = "alive";
			});
			const navigationCount = navigations.length;

			await input.fill(
				`请把当前文稿中的 ${originalToken} 改为 ${approvedToken}，保留其他内容不变。`,
			);
			await input.press("Enter");
			const approve = chat
				.getByRole("button", { name: "批准", exact: true })
				.first();
			await expect(approve).toBeVisible({ timeout: 90_000 });
			await approve.click();
			const approveAndContinue = chat.getByRole("button", {
				name: "批准并继续",
				exact: true,
			});
			await expect(approveAndContinue).toBeVisible();
			await approveAndContinue.click();

			await expect(page.getByTestId("affine-markdown-editor")).toContainText(
				approvedToken,
				{ timeout: 30_000 },
			);
			expect(navigations).toHaveLength(navigationCount);
			expect(
				await page.evaluate(
					() =>
						(window as Window & { __approvalGuardToken?: string })
							.__approvalGuardToken,
				),
			).toBe("alive");
			expect(
				await chat.locator("html").evaluate(
					() =>
						(window as Window & { __approvalFrameToken?: string })
							.__approvalFrameToken,
				),
			).toBe("alive");
			await expect(chat.locator("body")).toContainText(originalToken);
		} finally {
			await unlink(absolutePath).catch(() => undefined);
		}
	});
});
