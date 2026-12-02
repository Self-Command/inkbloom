import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const outputDir = join(tmpdir(), "inkbloom-rewrite-status");
await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
	baseURL: "http://127.0.0.1:4321",
	viewport: { width: 1440, height: 1000 },
	locale: "zh-CN",
	serviceWorkers: "block",
});
const page = await context.newPage();
const startedAt = Date.now();
const events = [];
const consoleErrors = [];

function elapsed() {
	return Math.round((Date.now() - startedAt) / 100) / 10;
}

function mark(type, detail = "") {
	events.push({ seconds: elapsed(), type, detail });
}

page.on("console", (message) => {
	if (message.type() === "error") {
		consoleErrors.push(message.text().slice(0, 500));
	}
});
page.on("pageerror", (error) => consoleErrors.push(error.message.slice(0, 500)));

let accepted = false;
try {
	mark("navigate");
	await page.goto("/studio/write/?doc=guide", { waitUntil: "domcontentloaded" });
	await page.locator('[data-studio-ready="true"]').waitFor({ timeout: 30_000 });
	await page.getByTestId("affine-markdown-editor").waitFor({ timeout: 30_000 });
	if (!(await page.locator(".as-librechat-panel").isVisible().catch(() => false))) {
		await page.getByTestId("as-chat-toggle").click();
	}

	const chat = page.frameLocator(".as-librechat-panel > iframe");
	const input = chat.locator('textarea[aria-label="消息输入"]');
	await input.waitFor({ timeout: 90_000 });
	mark("chat-ready");

	const newChat = chat
		.getByRole("link", { name: "新建对话" })
		.or(chat.getByRole("button", { name: "新建对话" }));
	if (await newChat.count()) {
		await newChat.first().click();
		await page.waitForTimeout(600);
	}

	const prompt = "用高级语法重新这篇文章记得要中文";
	await input.fill(prompt);
	const sentAt = Date.now();
	mark("send");
	await input.press("Enter");

	let firstStatusAt = null;
	let firstStatusText = "";
	let approvalAt = null;
	let finalText = "";
	const seenStatuses = new Set();
	const deadline = Date.now() + 240_000;

	while (Date.now() < deadline) {
		const snapshot = await chat.locator("body").evaluate(() => {
			const text = document.body?.innerText ?? "";
			const statuses = Array.from(document.querySelectorAll('[role="status"]'))
				.map((node) => node.textContent?.trim() ?? "")
				.filter(Boolean);
			const approve = Array.from(document.querySelectorAll("button")).some((button) =>
				/^批准(?:并继续)?$/.test((button.textContent ?? "").trim()),
			);
			const pending = Boolean(
				document.querySelector(
					'#pending-tool-approval-panel, [data-testid="pending-tool-approval-button"], [data-testid="tool-approval"]',
				),
			);
			return { text, statuses, approve, pending };
		});
		finalText = snapshot.text;

		for (const status of snapshot.statuses) {
			if (!/正在|等待你确认|修改已准备好/.test(status)) {
				continue;
			}
			if (firstStatusAt == null) {
				firstStatusAt = Math.round((Date.now() - sentAt) / 100) / 10;
				firstStatusText = status;
			}
			if (!seenStatuses.has(status)) {
				seenStatuses.add(status);
				mark("status", status);
			}
		}

		if (snapshot.approve || snapshot.pending) {
			approvalAt = Math.round((Date.now() - sentAt) / 100) / 10;
			mark("approval-visible");
			await page.screenshot({ path: join(outputDir, "approval.png"), fullPage: true });
			break;
		}
		await page.waitForTimeout(250);
	}

	if (approvalAt == null) {
		mark("approval-timeout");
		await page.screenshot({ path: join(outputDir, "timeout.png"), fullPage: true });
	} else {
		const reject = chat.getByRole("button", { name: "拒绝", exact: true }).first();
		if (await reject.count()) {
			await reject.click();
			const continueButton = chat
				.getByRole("button", { name: "继续", exact: true })
				.last();
			await continueButton.click({ timeout: 15_000 });
			accepted = true;
			mark("rejected");
		}
	}

	const result = {
		firstStatusAt,
		firstStatusText,
		approvalAt,
		seenStatuses: [...seenStatuses],
		rejected: accepted,
		consoleErrors,
		events,
		textTail: finalText.slice(-1000),
		outputDir,
	};
	await writeFile(join(outputDir, "result.json"), JSON.stringify(result, null, 2), "utf8");
	console.log(JSON.stringify(result, null, 2));
} catch (error) {
	mark("fatal", error instanceof Error ? error.message : String(error));
	await page.screenshot({ path: join(outputDir, "fatal.png"), fullPage: true }).catch(() => {});
	const result = {
		firstStatusAt: null,
		approvalAt: null,
		consoleErrors,
		events,
		outputDir,
	};
	await writeFile(join(outputDir, "result.json"), JSON.stringify(result, null, 2), "utf8");
	console.error(JSON.stringify(result, null, 2));
	process.exitCode = 1;
} finally {
	await browser.close();
}
