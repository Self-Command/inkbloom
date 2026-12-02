/**
 * Real-model CRUD matrix for the Inkbloom workspace MCP.
 * Requires the local Inkbloom and AI services on 4321/3080/27017.
 */

import { existsSync } from "node:fs";
import { readFile, rm, unlink, writeFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const id = Date.now().toString(36);
const path = `docs/ai-workspace-matrix-${id}.md`;
const renamed = `docs/ai-workspace-matrix-${id}-renamed.md`;
const absolute = resolve(root, path);
const renamedAbsolute = resolve(root, renamed);
const initial = [
	"# AI 工作区矩阵",
	"",
	":::tip[自动验收]",
	"AI_WORKSPACE_MATRIX_SENTINEL",
	":::",
	"",
].join("\n");
const final = [
	"# AI 工作区矩阵最终版",
	"",
	":::note[最终]",
	"AI_WORKSPACE_MATRIX_FINAL",
	":::",
	"",
].join("\n");

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
	viewport: { width: 1440, height: 900 },
});
const page = await context.newPage();
const steps = [];
let currentStep = null;
let deletedTrashId = null;

async function waitForIdle(chat, timeout = 120_000) {
	const started = performance.now();
	let approvals = 0;
	let sawActivity = false;
	let idleSince = 0;
	const deadline = Date.now() + timeout;
	const bodyText = async () =>
		await chat
			.locator("body")
			.innerText({ timeout: 2_000 })
			.catch(() => "");
	while (Date.now() < deadline) {
		const approve = chat
			.locator("button:not([disabled])")
			.filter({ hasText: "批准" })
			.first();
		if (await approve.isVisible().catch(() => false)) {
			sawActivity = true;
			idleSince = 0;
			approvals += 1;
			await approve.click();
			await page.waitForTimeout(350);
			const proceed = chat
				.locator("button:not([disabled])")
				.filter({ hasText: "继续" })
				.first();
			if (
				(await proceed.isVisible().catch(() => false)) &&
				(await proceed.isEnabled().catch(() => false))
			)
				await proceed.click();
			continue;
		}
		const stop = chat
			.getByRole("button", { name: "停止生成", exact: true })
			.first();
		if (await stop.isVisible().catch(() => false)) {
			sawActivity = true;
			idleSince = 0;
		} else if (sawActivity) {
			const text = await bodyText();
			if (!text) {
				idleSince = 0;
				await page.waitForTimeout(300);
				continue;
			}
			if (idleSince === 0) idleSince = Date.now();
			else if (Date.now() - idleSince > 1_200) {
				return {
					ms: Math.round(performance.now() - started),
					approvals,
					text,
				};
			}
		}
		await page.waitForTimeout(300);
	}
	throw Error("AI workspace turn timed out");
}

async function ask(chat, input, prompt, check) {
	const step = { prompt, started: new Date().toISOString() };
	currentStep = step;
	await input.fill(prompt);
	const send = chat
		.getByRole("button", { name: "发送消息", exact: true })
		.first();
	if (
		(await send.isVisible().catch(() => false)) &&
		(await send.isEnabled().catch(() => false))
	)
		await send.click();
	else await input.press("Enter");
	const result = await waitForIdle(chat);
	step.ms = result.ms;
	step.approvals = result.approvals;
	step.assistantTail = result.text.slice(-900);
	if (check) await check(result);
	steps.push(step);
	currentStep = null;
}

try {
	await page.goto("http://127.0.0.1:4321/studio/write/?doc=guide", {
		waitUntil: "domcontentloaded",
		timeout: 60_000,
	});
	await page.getByTestId("affine-markdown-editor").waitFor({ timeout: 60_000 });
	await page.getByTestId("as-chat-toggle").click();
	const chat = page.frameLocator(".as-librechat-panel > iframe");
	const input = chat.locator('textarea[aria-label="消息输入"]');
	await input.waitFor({ timeout: 90_000 });
	await page.waitForTimeout(1_500);
	const newChat = chat
		.getByRole("link", { name: "新建对话" })
		.or(chat.getByRole("button", { name: "新建对话" }));
	if (await newChat.count()) {
		await newChat.first().click();
		await page.waitForTimeout(1_000);
	}

	await ask(
		chat,
		input,
		"使用 inkbloom-workspace 的 list_files 工具列出 docs 目录第一层最多 10 个文件，只执行一次工具，不要修改任何文件。",
	);

	await ask(
		chat,
		input,
		`使用 inkbloom-workspace 的 create_file 工具创建 ${path}，内容必须严格为以下 Markdown，不要增减内容，不要执行其他工具：\n\n${initial}`,
		async () => {
			const source = await readFile(absolute, "utf8");
			if (source !== initial) throw Error("create_file content mismatch");
		},
	);

	await ask(
		chat,
		input,
		`使用 inkbloom-workspace 的 read_file 工具读取 ${path}，只执行一次，并在回答中确认看到 AI_WORKSPACE_MATRIX_SENTINEL。不要修改文件。`,
		async ({ text }) => {
			if (!text.includes("AI_WORKSPACE_MATRIX_SENTINEL"))
				throw Error("read_file response did not contain sentinel");
		},
	);

	await ask(
		chat,
		input,
		`先读取 ${path} 获取最新 sha256，然后使用 apply_file_patch 把正文中的 AI_WORKSPACE_MATRIX_SENTINEL 替换为 AI_WORKSPACE_MATRIX_PATCHED，不要修改其他内容。`,
		async () => {
			const source = await readFile(absolute, "utf8");
			if (!source.includes("AI_WORKSPACE_MATRIX_PATCHED"))
				throw Error("apply_file_patch did not apply");
		},
	);

	await ask(
		chat,
		input,
		`先读取 ${path} 获取最新 sha256，然后使用 write_file 将整个文件替换成以下 Markdown，不要增减内容：\n\n${final}`,
		async () => {
			const source = await readFile(absolute, "utf8");
			if (source !== final) throw Error("write_file content mismatch");
		},
	);

	await ask(
		chat,
		input,
		`使用 inkbloom-workspace 的 rename_file 把 ${path} 重命名为 ${renamed}，不要修改内容。`,
		async () => {
			if (existsSync(absolute) || !existsSync(renamedAbsolute))
				throw Error("rename_file filesystem state mismatch");
		},
	);

	await ask(
		chat,
		input,
		`使用 inkbloom-workspace 的 delete_file 删除 ${renamed}，并在回答中保留返回的 trashId。`,
		async ({ text }) => {
			if (existsSync(renamedAbsolute))
				throw Error("delete_file did not remove the file");
			deletedTrashId =
				/trashId\s*[：:]\s*([a-f0-9-]{36})/i.exec(text)?.[1] ?? null;
		},
	);

	await ask(
		chat,
		input,
		`使用 inkbloom-workspace 的 restore_file 恢复上一步删除的文件，必须使用上一步返回的 trashId。`,
		async () => {
			if (!existsSync(renamedAbsolute))
				throw Error("restore_file did not restore the file");
		},
	);

	await ask(
		chat,
		input,
		"使用 inkbloom-workspace 的 search_files 在 docs 目录搜索 AI_WORKSPACE_MATRIX_FINAL，只执行一次，不要修改文件。",
		async ({ text }) => {
			if (!text.includes("AI_WORKSPACE_MATRIX_FINAL"))
				throw Error("search_files response did not contain final sentinel");
		},
	);

	await ask(
		chat,
		input,
		`使用 inkbloom-workspace 的 read_file 读取恢复后的 ${renamed}，确认正文包含 AI_WORKSPACE_MATRIX_FINAL，不要修改文件。`,
		async ({ text }) => {
			if (!text.includes("AI_WORKSPACE_MATRIX_FINAL"))
				throw Error("restored content was not readable");
		},
	);

	const restored = await readFile(renamedAbsolute, "utf8");
	const report = {
		generatedAt: new Date().toISOString(),
		path,
		renamed,
		passed: true,
		tools: [
			"list_files",
			"create_file",
			"read_file",
			"apply_file_patch",
			"write_file",
			"rename_file",
			"delete_file",
			"restore_file",
			"search_files",
		],
		finalMatches: restored === final,
		steps,
	};
	const json = JSON.stringify(report, null, 2);
	await writeFile(
		resolve(root, "docs/studio-ai-workspace-matrix-2026-12-01.json"),
		json,
		"utf8",
	);
	await writeFile(
		resolve(root, "docs/studio-ai-workspace-matrix-2026-12-01.md"),
		[
			"# AI 工作区 CRUD 矩阵",
			"",
			`- 执行时间：${report.generatedAt}`,
			`- 探针：${path} → ${renamed}`,
			`- 工具：${report.tools.join(" / ")}`,
			`- 最终内容校验：${report.finalMatches ? "PASS" : "FAIL"}`,
			"",
			"| 场景 | 审批次数 | 耗时 |",
			"| --- | ---: | ---: |",
			...steps.map(
				(step, index) =>
					`| ${index + 1}. ${step.prompt.split("\n", 1)[0].slice(0, 90)} | ${step.approvals} | ${step.ms} ms |`,
			),
			"",
		].join("\n"),
		"utf8",
	);
	console.log(
		JSON.stringify(
			{
				passed: true,
				finalMatches: report.finalMatches,
				steps: steps.map((step) => ({
					approvals: step.approvals,
					ms: step.ms,
				})),
			},
			null,
			2,
		),
	);
} catch (error) {
	const report = {
		generatedAt: new Date().toISOString(),
		path,
		renamed,
		passed: false,
		error: error instanceof Error ? error.message : String(error),
		steps,
	};
	await writeFile(
		resolve(root, "docs/studio-ai-workspace-matrix-2026-12-01.json"),
		JSON.stringify(report, null, 2),
		"utf8",
	);
	throw error;
} finally {
	await browser.close();
	for (const candidate of [absolute, renamedAbsolute]) {
		try {
			await unlink(candidate);
		} catch {
			/* Probe did not exist. */
		}
	}
	if (deletedTrashId) {
		const trashRoot = resolve(root, ".studio-trash");
		const trashPath = resolve(trashRoot, deletedTrashId);
		if (trashPath.startsWith(trashRoot + sep))
			await rm(trashPath, { recursive: true, force: true }).catch(() => {});
	}
}
