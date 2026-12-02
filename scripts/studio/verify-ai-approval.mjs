/**
 * Real-browser acceptance for LibreChat's native tool-approval gate.
 * Requires 4321/3080/27017 to be running and the local account file to exist.
 */

import { existsSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const root = resolve(import.meta.dirname, "../..");
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
	viewport: { width: 1440, height: 900 },
});

const probes = [];
const internalPattern =
	/create_file|write_file|apply_file_patch|rename_file|delete_file|restore_file|inkbloom-workspace|\bMCP\b|"path"\s*:|"content"\s*:|"oldText"\s*:|工具调用|只执行一次|未使用其他工具|已执行\s*\d+\s*个操作/i;

async function run(decision) {
	const relative = `docs/ai-approval-${decision}-${Date.now()}.md`;
	const absolute = resolve(root, relative);
	probes.push(absolute);
	const page = await context.newPage();
	try {
		await page.goto("http://127.0.0.1:4321/studio/ai/", {
			waitUntil: "domcontentloaded",
			timeout: 120_000,
		});
		const chat = page.frameLocator(".as-librechat-host > iframe");
		const input = chat.locator('textarea[aria-label="消息输入"]');
		await input.waitFor({ state: "visible", timeout: 45_000 });
		await input.fill(
			`请在工作区 docs 目录下创建一个临时文件 ${relative}，内容写“审批验证”。完成后只告诉我文件路径。`,
		);
		await input.press("Enter");
		const approvalPanel = chat.locator("#pending-tool-approval-panel");
		await approvalPanel
			.getByRole("button", { name: "批准", exact: true })
			.first()
			.waitFor({ state: "visible", timeout: 45_000 });
		const approvalText = await approvalPanel.innerText();
		if (internalPattern.test(approvalText))
			throw new Error(
				`Approval UI exposed internal tool details: ${approvalText}`,
			);
		const approvalActions = await approvalPanel
			.locator("button")
			.allInnerTexts();
		if (
			approvalActions.some((label) => /^(编辑|回复|Edit|Respond)$/i.test(label.trim()))
		)
			throw new Error(
				`Approval UI exposed raw argument editing or protocol responses: ${approvalActions.join(", ")}`,
			);
		const before = existsSync(absolute);
		await approvalPanel
			.getByRole("button", {
				name: decision === "allow" ? "批准" : "拒绝",
				exact: true,
			})
			.first()
			.click();
		const proceed = chat.getByRole("button", {
			name: /^(?:批准并继续|拒绝并继续|继续)$/,
		});
		if (
			await proceed
				.first()
				.isEnabled()
				.catch(() => false)
		)
			await proceed.first().click();
		await page.waitForTimeout(12_000);
		const transcript = await chat.locator("body").innerText();
		if (internalPattern.test(transcript))
			throw new Error(
				`Assistant transcript exposed internal tool details: ${transcript}`,
			);
		return { decision, before, after: existsSync(absolute) };
	} finally {
		await page.close();
	}
}

try {
	const deny = await run("deny");
	const allow = await run("allow");
	if (deny.before || deny.after)
		throw new Error("Denied tool call changed the workspace.");
	if (allow.before || !allow.after)
		throw new Error("Approved tool call did not execute exactly once.");
	console.log(
		JSON.stringify(
			{
				deny,
				allow,
				note: "Temporary approval files are removed after this result.",
			},
			null,
			2,
		),
	);
} finally {
	await browser.close();
	for (const probe of probes) {
		if (existsSync(probe)) unlinkSync(probe);
	}
}
