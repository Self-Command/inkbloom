/**
 * Real browser acceptance for a current-document rewrite.
 *
 * The probe article is restored after the run. The test uses the real local
 * LibreChat account, DeepSeek Flash, the workspace approval gate, and the
 * Inkbloom preview endpoint; it never calls the provider directly.
 */

import { createHash } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { auditInkbloomSyntax } from "../../src/integration/studio-syntax-context.ts";

const root = resolve(import.meta.dirname, "../..");
const probeSlug = `runtime-rewrite-probe-${Date.now()}`;
const probePath = resolve(root, "src/content/posts", `${probeSlug}.md`);
const outputDir = resolve(
	process.env.INKBLOOM_QA_OUTPUT ??
		"C:/Users/BY9700/AppData/Local/Temp/inkbloom-ai-rewrite-runtime",
);
const prompt = "用高级语法重新这篇文章，记得要中文。";
const internalPattern =
	/read_file|write_file|apply_file_patch|inkbloom-workspace|mcp|"path"\s*:|"expectedHash"\s*:|工具调用|read_file 一次|只执行一次|执行\s*\d+\s*次/i;

const original = `---
title: "运行时改写探针"
published: 2026-12-01
description: "用于验证写作台长文档改写、审批和原生语法渲染的临时页面。"
tags: ["Probe", "Studio"]
category: Guides
draft: false
---

# 运行时改写探针

这是一篇用于验证写作台长文档改写链路的短文章。原文只用于测试，不包含任何对外发布的信息。

## 背景

写作台需要在用户提出改写要求后，直接读取当前文稿上下文，生成中文内容，并在写入前请求批准。

## 目标

- 保持结构清晰，段落自然。
- 使用 Inkbloom 已支持的扩展语法展示重点内容。
- 写入后能够通过本站原生预览渲染。

## 验证范围

请在不改变事实含义的前提下，把文章改写得更完整、更有层次，并至少加入提示块、步骤流和重点标记。所有标题与正文均使用简体中文。
`;
const originalHash = createHash("sha256").update(original).digest("hex");
await writeFile(probePath, original, "utf8");
await mkdir(outputDir, { recursive: true });

const startedAt = Date.now();
const events = [];
const at = () => Math.round((Date.now() - startedAt) / 100) / 10;
const log = (event, detail = "") => {
	const line = `${at()}s ${event}${detail ? ` ${detail}` : ""}`;
	events.push(line);
	console.log(line);
};

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
	baseURL: "http://127.0.0.1:4321",
	viewport: { width: 1440, height: 1000 },
	locale: "zh-CN",
});
const page = await context.newPage();
let requestPayload = null;
// The writing desk is exercised as a user sees it after load. Vite's dev
// websocket would otherwise replace the whole document whenever another
// workspace write lands, closing the sidebar and invalidating the interaction
// under test.
await page.routeWebSocket(/^ws:\/\/127\.0\.0\.1:4321\/\?token=/, (webSocket) =>
	webSocket.close(),
);
const result = {
	ok: false,
	prompt,
	originalHash,
	status: null,
	approvalText: null,
	transcript: "",
	finalFile: null,
	rendered: false,
	timings: {},
	error: null,
};

page.on("request", (request) => {
	if (
		request.method() === "POST" &&
		new URL(request.url()).pathname.endsWith("/chat/agents") &&
		request.postData()?.includes("用高级语法重新这篇文章")
	) {
		requestPayload = request.postDataJSON();
	}
});
page.on("pageerror", (error) => log("pageerror", error.message.slice(0, 300)));

try {
	log("open", "runtime rewrite probe");
	await page.goto(`/studio/write/?doc=${probeSlug}`, {
		waitUntil: "domcontentloaded",
	});
	await page.locator('[data-studio-ready="true"]').waitFor({ timeout: 45_000 });
	await page.getByTestId("affine-markdown-editor").waitFor({ timeout: 45_000 });
	const initialEditorText = await page
		.getByTestId("affine-markdown-editor")
		.textContent();

	const panel = page.locator(".as-librechat-panel");
	if (!(await panel.isVisible().catch(() => false))) {
		await page.getByTestId("as-chat-toggle").click();
	}
	const iframe = page.locator(".as-librechat-panel > iframe");
	await iframe.waitFor({ timeout: 60_000 });
	const chat = page.frameLocator(".as-librechat-panel > iframe");
	const input = chat.locator('textarea[aria-label="消息输入"]');
	await input.waitFor({ timeout: 90_000 });
	log("ready", "chat input visible");

	const newChat = chat
		.getByRole("link", { name: "新建对话" })
		.or(chat.getByRole("button", { name: "新建对话" }));
	if (await newChat.count()) {
		await newChat.first().click();
		await page.waitForTimeout(800);
	}

	await input.fill(prompt);
	const sentAt = Date.now();
	await input.press("Enter");
	log("sent", prompt);

	let approvalFound = false;
	let firstStatus = null;
	let stopSeen = false;
	const deadline = Date.now() + 240_000;

	while (Date.now() < deadline) {
		const panelVisible = await page
			.locator(".as-librechat-panel")
			.isVisible()
			.catch(() => false);
		if (!panelVisible) {
			await page.locator('[data-studio-ready="true"]').waitFor({
				timeout: 30_000,
			});
			const toggle = page.getByTestId("as-chat-toggle");
			await toggle.waitFor({ state: "visible", timeout: 15_000 });
			await toggle.click();
			await page.locator(".as-librechat-panel > iframe").waitFor({
				timeout: 60_000,
			});
		}
		const snapshot = await page.evaluate(() => {
			try {
				const frame = document.querySelector(".as-librechat-panel > iframe");
				const doc =
					frame instanceof HTMLIFrameElement ? frame.contentDocument : null;
				if (!doc?.body) {
					return {
						body: "",
						status: "",
						stop: false,
						approval: false,
					};
				}
				const approval = doc.querySelector("#pending-tool-approval-panel");
				return {
					body: doc.body.textContent ?? "",
					status: Array.from(
						doc.querySelectorAll(
							'[data-testid="inkbloom-activity-status"], [data-testid="inkbloom-ai-tool-progress"], [role="status"]',
						),
					)
						.map(
							(element) =>
								element.textContent?.replace(/\s+/g, " ").trim() ?? "",
						)
						.filter(Boolean)
						.join(" | "),
					stop: Array.from(doc.querySelectorAll("button")).some((button) =>
						/停止|Stop/.test(
							button.getAttribute("aria-label") ?? button.textContent ?? "",
						),
					),
					approval:
						approval != null &&
						getComputedStyle(approval).display !== "none" &&
						approval.getBoundingClientRect().height > 0,
				};
			} catch {
				return { body: "", status: "", stop: false, approval: false };
			}
		});
		if (snapshot.status && firstStatus == null) {
			firstStatus = { at: Date.now() - sentAt, text: snapshot.status };
			result.status = firstStatus;
			log("status", `${firstStatus.at}ms ${firstStatus.text}`);
		}
		if (snapshot.stop) stopSeen = true;
		if (snapshot.approval) {
			approvalFound = true;
			result.timings.approvalMs = Date.now() - sentAt;
			result.approvalText = await chat
				.locator("#pending-tool-approval-panel")
				.textContent()
				.then((value) => value ?? "");
			await page.screenshot({
				path: resolve(outputDir, "approval.png"),
				fullPage: true,
			});
			log("approval", `${result.timings.approvalMs}ms`);
			break;
		}
		if (stopSeen && !snapshot.stop) break;
		await page.waitForTimeout(400);
	}

	if (!approvalFound) {
		throw new Error(
			`Approval did not appear within 240s; request=${Boolean(requestPayload)}`,
		);
	}
	const promptPrefix =
		typeof requestPayload?.promptPrefix === "string"
			? requestPayload.promptPrefix
			: "";
	if (!promptPrefix.includes(`"sourceHash":"${originalHash}"`)) {
		throw new Error("Agent request did not carry the current document hash.");
	}
	if (internalPattern.test(result.approvalText ?? "")) {
		throw new Error("Approval UI exposed internal tool details.");
	}

	await chat.getByRole("button", { name: "批准", exact: true }).first().click();
	const proceed = chat
		.getByRole("button", { name: /^(?:批准并继续|继续)$/ })
		.last();
	await proceed.waitFor({ state: "visible", timeout: 15_000 });
	await proceed.click();
	const approvedAt = Date.now();
	log("approved", "waiting for persisted rewrite");

	await chat
		.locator("#pending-tool-approval-panel")
		.waitFor({ state: "hidden", timeout: 30_000 });
	let finalFile = original;
	let finalHash = originalHash;
	const persistedDeadline = Date.now() + 180_000;
	while (Date.now() < persistedDeadline) {
		finalFile = await readFile(probePath, "utf8");
		finalHash = createHash("sha256").update(finalFile).digest("hex");
		if (finalHash !== originalHash) break;
		await page.waitForTimeout(250);
	}
	result.timings.approvedToSettledMs = Date.now() - approvedAt;

	result.finalFile = {
		hash: finalHash,
		bytes: Buffer.byteLength(finalFile),
		changed: finalHash !== originalHash,
	};
	const syntaxIssues = auditInkbloomSyntax(finalFile);
	if (finalHash === originalHash) {
		throw new Error(
			"Approval resumed but the current document did not change.",
		);
	}
	if (syntaxIssues.length > 0) {
		throw new Error(
			`Persisted file has invalid syntax: ${syntaxIssues[0].message}`,
		);
	}
	await page.waitForFunction(
		(initial) => {
			const content = document.querySelector(
				'[data-testid="affine-markdown-editor"]',
			);
			return content != null && content.textContent !== initial;
		},
		initialEditorText,
		{ timeout: 20_000 },
	);

	const markdown = finalFile.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
	const preview = await fetch("http://127.0.0.1:4321/__studio/preview/", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Origin: "http://127.0.0.1:4321",
		},
		body: JSON.stringify({
			markdown,
			title: "运行时改写探针",
			format: "markdown",
			presentation: "gallery",
			documentId: probeSlug,
		}),
	});
	const previewBody = await preview.json().catch(() => ({}));
	result.rendered =
		preview.ok &&
		typeof previewBody.html === "string" &&
		previewBody.html.includes("studio-native-preview");
	if (!result.rendered) {
		throw new Error(`Inkbloom preview failed with status ${preview.status}.`);
	}

	result.transcript = ((await chat.locator("body").textContent()) ?? "").slice(
		-12_000,
	);
	if (internalPattern.test(result.transcript)) {
		throw new Error("Final transcript exposed internal tool details.");
	}
	if (!/[\u3400-\u9fff]/.test(result.transcript)) {
		throw new Error("Final assistant transcript is not Chinese.");
	}
	result.timings.totalMs = Date.now() - sentAt;
	result.ok = true;
	await page.screenshot({
		path: resolve(outputDir, "final.png"),
		fullPage: true,
	});
	log("pass", JSON.stringify(result.timings));
} catch (error) {
	result.error = error instanceof Error ? error.message : String(error);
	log("fail", result.error);
	await page
		.screenshot({ path: resolve(outputDir, "failure.png"), fullPage: true })
		.catch(() => undefined);
} finally {
	await writeFile(
		resolve(outputDir, "events.log"),
		`${events.join("\n")}\n`,
		"utf8",
	);
	await writeFile(
		resolve(outputDir, "result.json"),
		`${JSON.stringify(result, null, 2)}\n`,
		"utf8",
	);
	await unlink(probePath).catch(() => undefined);
	await browser.close();
	if (!result.ok) process.exitCode = 1;
}
