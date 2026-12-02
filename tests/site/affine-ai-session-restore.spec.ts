import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

test.use({ trace: "off" });

async function latestConversation() {
	const appRoot = join(process.cwd(), "tools", "librechat");
	const requireFromLibreChat = createRequire(join(appRoot, "package.json"));
	const { MongoClient } = requireFromLibreChat("mongodb") as {
		MongoClient: new (uri: string) => {
			connect(): Promise<void>;
			close(): Promise<void>;
			db(): {
				collection(name: string): {
					findOne(
						filter: Record<string, unknown>,
						options: Record<string, unknown>,
					): Promise<Record<string, unknown> | null>;
					countDocuments(filter: Record<string, unknown>): Promise<number>;
				};
			};
		};
	};
	const env = await readFile(join(appRoot, ".env"), "utf8");
	const uri = /^MONGO_URI\s*=\s*(.+)$/m
		.exec(env)?.[1]
		?.trim()
		.replace(/^['"]|['"]$/g, "");
	if (!uri) throw new Error("MONGO_URI is unavailable");
	const client = new MongoClient(uri);
	await client.connect();
	try {
		const database = client.db();
		const conversation = await database
			.collection("conversations")
			.findOne(
				{ title: { $exists: true, $nin: ["", null] } },
				{ sort: { updatedAt: -1 } },
			);
		if (!conversation?.conversationId) {
			throw new Error("No saved LibreChat conversation is available");
		}
		const messageCount = await database.collection("messages").countDocuments({
			conversationId: conversation.conversationId,
		});
		return {
			id: String(conversation.conversationId),
			title: String(conversation.title),
			messageCount,
		};
	} finally {
		await client.close();
	}
}

test.describe("LibreChat native conversation restore", () => {
	test.describe.configure({ timeout: 90_000 });

	test("reload restores the same native conversation and its messages", async ({
		page,
	}) => {
		const conversation = await latestConversation();
		test.skip(conversation.messageCount === 0, "No persisted conversation");

		await page.goto("/studio/write/?doc=guide", {
			waitUntil: "domcontentloaded",
		});
		await page.evaluate(
			([key, value]) => localStorage.setItem(key, value),
			["inkbloom:librechat:route", `/c/${conversation.id}`] as const,
		);
		await page.reload({ waitUntil: "domcontentloaded" });
		await expect(page.getByTestId("affine-markdown-editor")).toBeVisible();
		await page.getByTestId("as-chat-toggle").click();

		const iframe = page.locator(".as-librechat-panel > iframe");
		await expect(iframe).toBeVisible({ timeout: 60_000 });
		const chat = page.frameLocator(".as-librechat-panel > iframe");
		await expect(chat.locator('textarea[aria-label="消息输入"]')).toBeVisible({
			timeout: 90_000,
		});
		await expect
			.poll(() => iframe.getAttribute("src"))
			.toContain(`/c/${conversation.id}`);
		await expect(chat.locator("body")).toContainText(conversation.title, {
			timeout: 30_000,
		});

		await page.reload({ waitUntil: "domcontentloaded" });
		await expect(page.getByTestId("affine-markdown-editor")).toBeVisible();
		await page.getByTestId("as-chat-toggle").click();
		const restored = page.locator(".as-librechat-panel > iframe");
		await expect(restored).toBeVisible({ timeout: 60_000 });
		await expect
			.poll(() => restored.getAttribute("src"))
			.toContain(`/c/${conversation.id}`);
		const restoredChat = page.frameLocator(".as-librechat-panel > iframe");
		await expect(
			restoredChat.locator('textarea[aria-label="消息输入"]'),
		).toBeVisible({
			timeout: 90_000,
		});
		await expect(restoredChat.locator("body")).toContainText(
			conversation.title,
			{ timeout: 30_000 },
		);
	});
});
