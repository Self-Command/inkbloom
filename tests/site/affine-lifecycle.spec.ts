import { expect, test } from "@playwright/test";

test.describe("content and repository lifecycle", () => {
	test("new content dialog covers all collections and creates a real payload", async ({
		page,
	}) => {
		let posted: { kind?: string; title?: string; slug?: string } | undefined;
		await page.route("**/__studio/content/create-content", async (route) => {
			posted = route.request().postDataJSON();
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					path: "src/content/moments/new-moment.md",
					kind: "moment",
					slug: "new-moment",
					docId: "moment:new-moment",
				}),
			});
		});
		await page.goto("/studio/", { waitUntil: "networkidle" });
		await page.getByRole("button", { name: "新建内容" }).first().click();
		const dialog = page.getByRole("dialog", { name: "新建内容" });
		await expect(dialog).toBeVisible();
		for (const kind of ["post", "moment", "series", "page"]) {
			const card = page.locator(`.as-content-kind-card[data-kind="${kind}"]`);
			await card.click();
			await expect(card).toHaveAttribute("data-active", "true");
		}
		await page.locator('.as-content-kind-card[data-kind="moment"]').click();
		await page.getByTestId("lifecycle-content-title").fill("新的动态");
		await page.getByTestId("lifecycle-content-slug").fill("new-moment");
		await Promise.all([
			page.waitForURL(/\/studio\/write\/\?/),
			page.getByTestId("lifecycle-create-content").click(),
		]);
		expect(posted).toMatchObject({
			kind: "moment",
			title: "新的动态",
			slug: "new-moment",
		});
	});

	test("content selection exposes rename and recoverable delete", async ({
		page,
	}) => {
		let renamed:
			| { path?: string; newPath?: string; expectedHash?: string }
			| undefined;
		let sourcePath = "";
		await page.route("**/__studio/content/file?*", async (route) => {
			sourcePath =
				new URL(route.request().url()).searchParams.get("path") ?? "";
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					path: sourcePath,
					exists: true,
					content: "# Guide",
					sha256: "a".repeat(64),
				}),
			});
		});
		await page.route("**/__studio/content/rename", async (route) => {
			renamed = route.request().postDataJSON();
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					path: renamed?.path,
					newPath: renamed?.newPath,
				}),
			});
		});
		await page.goto("/studio/", { waitUntil: "networkidle" });
		const first = page.locator(".as-document-item").first();
		await first.locator('input[type="checkbox"]').check();
		await page.getByRole("button", { name: "重命名" }).click();
		const dialog = page.getByRole("dialog", { name: "重命名" });
		await expect(dialog).toBeVisible();
		await page.getByTestId("lifecycle-rename-name").fill("guide-renamed.md");
		await page.getByRole("button", { name: "应用重命名" }).click();
		await expect.poll(() => renamed).toBeTruthy();
		const expectedPath = `${sourcePath.slice(0, sourcePath.lastIndexOf("/"))}/guide-renamed.md`;
		expect(renamed?.path).toBe(sourcePath);
		expect(renamed?.newPath).toBe(expectedPath);
		expect(renamed?.expectedHash).toBe("a".repeat(64));
		await expect(
			page.getByRole("button", { name: "移到回收站" }),
		).toBeVisible();
	});

	test("file manager creates, renames and restores through recoverable trash", async ({
		page,
	}) => {
		const requests: string[] = [];
		await page.route("**/__studio/content/write", async (route) => {
			requests.push("write");
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					path: "src/content/spec/lifecycle-test.md",
					sha256: "b".repeat(64),
					created: true,
				}),
			});
		});
		await page.route("**/__studio/content/trash", async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					entries: [
						{
							id: "11111111-1111-4111-8111-111111111111",
							path: "src/content/spec/deleted.md",
							deletedAt: "2026-11-30T00:00:00.000Z",
							size: 12,
						},
					],
				}),
			});
		});
		await page.route("**/__studio/content/restore", async (route) => {
			requests.push("restore");
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					path: "src/content/spec/deleted.md",
					restored: true,
				}),
			});
		});
		await page.goto("/studio/files/", { waitUntil: "networkidle" });
		await page.getByRole("button", { name: "新建文件" }).click();
		await page.getByTestId("lifecycle-file-name").fill("lifecycle-test.md");
		await page.getByTestId("lifecycle-file-content").fill("# Test\n");
		await page.getByRole("button", { name: "创建文件" }).click();
		await expect.poll(() => requests.includes("write")).toBe(true);
		await page.waitForURL(/lifecycle-test/);
		await page.waitForLoadState("domcontentloaded");
		await page.waitForTimeout(900);

		await page.getByRole("button", { name: "打开回收站" }).click();
		await expect(page.getByRole("dialog", { name: "回收站" })).toBeVisible();
		await expect(page.getByText("deleted.md", { exact: true })).toBeVisible();
		await page.getByRole("button", { name: "恢复", exact: true }).click();
		await expect.poll(() => requests.includes("restore")).toBe(true);
	});

	test("history restores one file only after diff preview", async ({
		page,
	}) => {
		const repository = await page.request.get("/__studio/repository/");
		expect(repository.ok()).toBeTruthy();
		const payload = (await repository.json()) as {
			commits?: Array<{
				sha: string;
				files: Array<{ path: string; binary?: boolean; patch?: string }>;
			}>;
		};
		const commit = payload.commits?.find((entry) =>
			entry.files.some(
				(file) =>
					!file.binary &&
					Boolean(file.patch) &&
					/^(?:src\/content\/|src\/config\/|src\/data\/|public\/)/.test(
						file.path,
					),
			),
		);
		expect(commit).toBeTruthy();
		const file = commit?.files.find(
			(candidate) =>
				!candidate.binary &&
				Boolean(candidate.patch) &&
				/^(?:src\/content\/|src\/config\/|src\/data\/|public\/)/.test(
					candidate.path,
				),
		);
		expect(file).toBeTruthy();
		let restored: Record<string, unknown> | undefined;
		await page.route("**/__studio/content/history-preview?*", async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					sha: commit?.sha,
					path: file?.path,
					content: "historical",
					currentContent: "current",
					currentHash: "c".repeat(64),
				}),
			});
		});
		await page.route("**/__studio/content/restore-history", async (route) => {
			restored = route.request().postDataJSON();
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					path: file?.path,
					sha: commit?.sha,
					restored: true,
				}),
			});
		});
		await page.goto(`/studio/history/?commit=${commit?.sha}`, {
			waitUntil: "domcontentloaded",
		});
		await page.getByRole("button", { name: "恢复此版本" }).first().click();
		const dialog = page.locator(".as-history-dialog");
		await expect(dialog).toBeVisible();
		await expect(dialog.getByText("提交 diff", { exact: true })).toBeVisible();
		await dialog.getByRole("button", { name: "确认恢复此文件" }).click();
		await expect.poll(() => restored).toBeTruthy();
		expect(restored).toMatchObject({
			sha: commit?.sha,
			path: file?.path,
			expectedHash: "c".repeat(64),
		});
	});

	test("lifecycle dialogs fit mobile and content writes reject hostile origins", async ({
		page,
		request,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto("/studio/", { waitUntil: "networkidle" });
		await page.getByRole("button", { name: "新建内容" }).first().click();
		const dialog = page.getByRole("dialog", { name: "新建内容" });
		await expect(dialog).toBeVisible();
		const box = await dialog.boundingBox();
		expect(box?.width).toBeLessThanOrEqual(390);
		expect(box?.height).toBeLessThanOrEqual(844);
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBe(true);

		const origin = new URL(page.url()).origin;
		const hostile = await request.post(`${origin}/__studio/content/write`, {
			headers: {
				Origin: "https://attacker.example",
				"Content-Type": "application/json",
			},
			data: {
				path: "src/content/spec/hostile.md",
				content: "x",
				create: true,
			},
		});
		expect(hostile.status()).toBe(403);
		const denied = await request.post(`${origin}/__studio/content/write`, {
			headers: {
				Origin: origin,
				"Content-Type": "application/json",
			},
			data: {
				path: ".env",
				content: "SECRET=1",
				create: true,
			},
		});
		expect(denied.status()).toBe(403);
	});

	test("file rename accepts a controlled full repository path", async ({
		page,
	}) => {
		let renamed:
			| { path?: string; newPath?: string; expectedHash?: string }
			| undefined;
		await page.route("**/__studio/content/file?*", async (route) => {
			const path =
				new URL(route.request().url()).searchParams.get("path") ?? "";
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					path,
					exists: true,
					content: "# Guide",
					sha256: "d".repeat(64),
				}),
			});
		});
		await page.route("**/__studio/content/rename", async (route) => {
			renamed = route.request().postDataJSON();
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					path: renamed?.path,
					newPath: renamed?.newPath,
				}),
			});
		});
		await page.goto("/studio/files/?path=src/content/posts/guide/index.md", {
			waitUntil: "domcontentloaded",
		});
		await page.locator('[data-studio-ready="true"]').waitFor();
		await expect(page.locator(".pl-file-inspector")).toContainText("index.md");
		await page.getByRole("button", { name: "重命名" }).click();
		const dialog = page.getByRole("dialog", { name: "重命名" });
		await expect(dialog).toBeVisible();
		await page
			.getByTestId("lifecycle-rename-name")
			.fill("src/content/posts/guide/moved.md");
		await page.getByRole("button", { name: "应用重命名" }).click();
		await expect.poll(() => renamed).toBeTruthy();
		expect(renamed).toMatchObject({
			path: "src/content/posts/guide/index.md",
			newPath: "src/content/posts/guide/moved.md",
			expectedHash: "d".repeat(64),
		});
	});
});
