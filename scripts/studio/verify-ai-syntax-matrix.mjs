/**
 * Real-provider matrix for every Inkbloom manifest form.
 *
 * The script sends natural-language authoring requests through the editor AI
 * pipeline, validates the returned source against the manifest index, and
 * renders each accepted response through the Stock Inkbloom preview endpoint.
 * No provider secret or generated credential is written to the report.
 */

import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
	auditInkbloomSyntax,
	buildSyntaxContext,
	syntaxKnowledgeSummary,
} from "../../src/integration/studio-syntax-context.ts";
import { runAiSession } from "../../src/integration/studio-ai.ts";

const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const manifest = JSON.parse(
	await readFile(resolve(root, "src/plugins/markdown/manifest.json"), "utf8"),
);
const connectionFile = JSON.parse(
	await readFile(resolve(root, ".studio-ai/chatui.json"), "utf8"),
);
const connection = {
	baseURL: String(connectionFile.baseURL),
	model: "deepseek-flash",
	apiKey: String(connectionFile.apiKey),
};
const origin = "http://127.0.0.1:4321";
const previewUrl = `${origin}/__studio/preview/`;
const fixture = {
	title: "AI syntax matrix",
	markdown: "# AI syntax matrix\n\nChoose the exact requested Inkbloom syntax.",
};

const requests = [
	{
		family: "abbreviation",
		form: 0,
		prompt:
			"只输出可插入 Markdown，定义缩写 SSR 为 Server-Side Rendering，并在下一行使用 SSR。必须使用 Inkbloom 缩写语法，不要解释，不要用外层代码围栏。",
		match: /\*\[SSR\]:[^\n]+\n(?:[\s\S]*\bSSR\b)/,
	},
	{
		family: "acfun",
		form: 0,
		prompt:
			'只输出可插入 Markdown，使用 Inkbloom 的 AcFun 视频语法，acid 用 "123456"，标题用 "测试视频"。不要解释，不要用外层代码围栏。',
		match: /::acfun\s*\{/,
	},
	{
		family: "admonition",
		form: 0,
		prompt:
			"只输出可插入 Markdown，使用 Inkbloom 的 tip 容器和自定义标题“提示”。不要解释，不要用外层代码围栏。",
		match: /:::tip\[提示\]/,
	},
	{
		family: "admonition",
		form: 1,
		prompt:
			"只输出可插入 Markdown，使用 Inkbloom 的 warning 容器的空格标题形式，标题写“请注意”。不要解释，不要用外层代码围栏。",
		match: /:::\s+warning\s+请注意/,
	},
	{
		family: "admonition",
		form: 2,
		prompt:
			"只输出可插入 Markdown，使用 GitHub Alert 形式的 TIP 警告块。不要解释，不要用外层代码围栏。",
		match: />\s*\[!TIP\]/,
	},
	{
		family: "artplayer",
		form: 0,
		prompt:
			'只输出可插入 Markdown，使用 Inkbloom 的 ArtPlayer 视频语法，src 用 "https://example.com/demo.mp4"，标题用 "演示"。不要解释，不要用外层代码围栏。',
		match: /::artplayer\s*\{/,
	},
	{
		family: "audio-reader",
		form: 0,
		prompt:
			'只输出可插入 Markdown，使用 Inkbloom 的音频朗读语法，src 用 "/assets/audio/Baka.wav"，标题用 "朗读"。不要解释，不要用外层代码围栏。',
		match: /:audio-reader\[[^\]]*\]\{[^}]*src=/,
	},
	{
		family: "bilibili",
		form: 0,
		prompt:
			'只输出可插入 Markdown，使用 Inkbloom 的 Bilibili 视频语法，bvid 用 "BV1xx411c7mD"，标题用 "示例"，p 用 1。不要解释，不要用外层代码围栏。',
		match: /::bilibili\s*\{/,
	},
	{
		family: "code-tree",
		form: 0,
		prompt:
			'只输出可插入 Markdown，使用 Inkbloom 的 code-tree 容器，title 用 "源码"，entry 用 "src/index.ts"。不要解释，不要用外层代码围栏。',
		match: /:::code-tree\s*\{/,
	},
	{
		family: "code-tree",
		form: 1,
		prompt:
			'只输出可插入 Markdown，使用 Inkbloom 的 @[code-tree ...](dir) 单行形式，方括号内必须同时有 title="站点配置" 和 entry="siteConfig.ts"，目录用 "/src/config"。不要解释，不要用外层代码围栏。',
		match:
			/@\[code-tree[^\]]*title="站点配置"[^\]]*entry="siteConfig\.ts"[^\]]*\]\(\/src\/config\)/,
	},
	{
		family: "collapse-panels",
		form: 0,
		prompt:
			"只输出可插入 Markdown，使用 Inkbloom 的 collapse 容器和一个可展开面板。不要解释，不要用外层代码围栏。",
		match: /:::\s*collapse\b/,
	},
	{
		family: "collapse-panels",
		form: 1,
		prompt:
			"只输出可插入 Markdown，使用 Inkbloom 的 collapse 属性形式，设置 accordion=true 和 expand=true。不要解释，不要用外层代码围栏。",
		match: /:::collapse\s*\{[^}]*accordion\s*=\s*true/,
	},
	{
		family: "content-annotation",
		form: 0,
		prompt:
			"只输出可插入 Markdown，使用 Inkbloom 的内容批注行内引用 [+说明] 和一个批注定义。不要解释，不要用外层代码围栏。",
		match: /\[\+[^\]]+\][\s\S]*\[\+[^\]]+\]:/,
	},
	{
		family: "content-annotation",
		form: 1,
		prompt:
			"只输出可插入 Markdown，使用 Inkbloom 的块级内容批注定义形式，标签用“补充”。不要解释，不要用外层代码围栏。",
		match: /\[\+补充\]:/,
	},
	{
		family: "expressive-code",
		form: 0,
		prompt:
			'只输出一个 JavaScript fenced code block，使用 Inkbloom Expressive Code 元数据，设置 title="app.js" 和 showLineNumbers。不要解释，不要在代码块外再包代码围栏。',
		match: /```(?:js|javascript)\b[^\n]*(?:title=|showLineNumbers)/,
	},
	{
		family: "fields",
		form: 0,
		prompt:
			"只输出可插入 Markdown，使用 Inkbloom 的字段卡片 field-group，包含两个 field。不要解释，不要用外层代码围栏。",
		match: /:{3,}\s*field-group[\s\S]*:{3,}\s*field\b[\s\S]*:{3,}\s*field\b/,
	},
	{
		family: "file-tree",
		form: 0,
		prompt:
			'只输出可插入 Markdown，使用 Inkbloom 的 file-tree 容器，标题用 "项目结构"，包含 src 和 index.ts。不要解释，不要用外层代码围栏。',
		match: /:::file-tree\s*\{/,
	},
	{
		family: "file-tree",
		form: 1,
		prompt:
			'只输出一个 file-tree fenced code block，标题用 "项目结构"，展示 src/index.ts。不要解释。',
		match: /```file-tree\b/,
	},
	{
		family: "github-card",
		form: 0,
		prompt:
			'只输出可插入 Markdown，使用 Inkbloom 的 GitHub 仓库卡片语法，repo 用 "owner/repo"。不要解释，不要用外层代码围栏。',
		match: /::github\s*\{[^}]*repo=/,
	},
	{
		family: "image-grid",
		form: 0,
		prompt:
			'只输出可插入 Markdown，使用 Inkbloom 的 grid 容器，两列，两张图片，路径分别用 "https://picsum.photos/seed/one/800/500" 和 "https://picsum.photos/seed/two/800/500"。不要解释，不要用外层代码围栏。',
		match: /:::grid\s*\{[^}]*columns="2"/,
	},
	{
		family: "image-presentation",
		form: 0,
		prompt:
			'只输出可插入 Markdown，使用 Inkbloom 的图片语法，图片地址用 "https://picsum.photos/seed/presentation/800/500"，宽度 50%，图注写 "示例图片"。不要解释，不要用外层代码围栏。',
		match: /!\[[^\]]*w-\d+%\]\([^)]+\s+"[^"]+"\)/,
	},
	{
		family: "include",
		form: 0,
		prompt:
			'只输出可插入 Markdown，使用 Inkbloom 的 include 语法引用 "src/content/posts/guide/index.md"。不要解释，不要用外层代码围栏。',
		match: /<!--\s*@include:\s*src\/content\/posts\/guide\/index\.md\s*-->/,
	},
	{
		family: "include",
		form: 1,
		prompt:
			'只输出可插入 Markdown，使用 Inkbloom 的 include 行范围语法引用 "src/content/posts/guide/index.md{1-3}"。不要解释，不要用外层代码围栏。',
		match:
			/<!--\s*@include:\s*src\/content\/posts\/guide\/index\.md\{1-3\}\s*-->/,
	},
	{
		family: "include",
		form: 2,
		prompt:
			'只输出可插入 Markdown，使用 Inkbloom 的 include 命名区域语法引用 "src/content/posts/guide/index.md#demo"。不要解释，不要用外层代码围栏。',
		match:
			/<!--\s*@include:\s*src\/content\/posts\/guide\/index\.md#demo\s*-->/,
	},
	{
		family: "marker",
		form: 0,
		prompt:
			"只输出可插入 Markdown，使用 Inkbloom 的高亮标记语法高亮“重点内容”。不要解释，不要用外层代码围栏。",
		match: /==重点内容==/,
	},
	{
		family: "marker",
		form: 1,
		prompt:
			"只输出可插入 Markdown，使用 Inkbloom 的高亮标记语法并附带一个变体后缀。不要解释，不要用外层代码围栏。",
		match: /==[^=\n]+==\{\.[a-z0-9-]+\}/i,
	},
	{
		family: "math",
		form: 0,
		prompt:
			"只输出可插入 Markdown，使用 Inkbloom 的行内数学公式，写出 x 的平方。不要解释，不要用外层代码围栏。",
		match: /\$[^$\n]+\$/,
	},
	{
		family: "math",
		form: 1,
		prompt:
			"只输出可插入 Markdown，使用 Inkbloom 的块级数学公式，写出 x 的平方。不要解释，不要用外层代码围栏。",
		match: /\$\$[\s\S]*\$\$/,
	},
	{
		family: "mermaid",
		form: 0,
		prompt:
			"只输出一个 Mermaid fenced code block，画 A 到 B 的流程图。不要解释。",
		match: /```mermaid\b[\s\S]*A[\s\S]*B/,
	},
	{
		family: "option-groups",
		form: 0,
		prompt:
			"只输出可插入 Markdown，使用 Inkbloom 的 tabs 容器，包含“选项一”和“选项二”两个标签页。不要解释，不要用外层代码围栏。",
		match: /:::\s*tabs\b[\s\S]*选项一[\s\S]*选项二/,
	},
	{
		family: "spoiler",
		form: 0,
		prompt:
			"只输出可插入 Markdown，使用 Inkbloom 的行内剧透语法隐藏“结局”。不要解释，不要用外层代码围栏。",
		match: /:spoiler\[结局\]/,
	},
	{
		family: "steps",
		form: 0,
		prompt:
			'只输出可插入 Markdown，使用 Inkbloom 的 steps 属性形式，title 为 "流程"，start 为 1，包含两个步骤。不要解释，不要用外层代码围栏。',
		match: /:::steps\s*\{[^}]*title=/,
	},
	{
		family: "steps",
		form: 1,
		prompt:
			"只输出可插入 Markdown，使用 Inkbloom 的 steps 标题形式，标题为“流程”，包含两个步骤。不要解释，不要用外层代码围栏。",
		match: /:::steps\[流程\][\s\S]*/,
	},
	{
		family: "youtube",
		form: 0,
		prompt:
			'只输出可插入 Markdown，使用 Inkbloom 的 YouTube 视频语法，id 用 "dQw4w9WgXcQ"，标题用 "示例"。不要解释，不要用外层代码围栏。',
		match: /::youtube\s*\{/,
	},
];

function parseArguments(text) {
	return text.replace(/\r\n/g, "\n");
}

async function generate(entry) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 90_000);
	let text = "";
	try {
		await runAiSession(
			{
				connection,
				messages: [{ role: "user", content: entry.prompt }],
				mode: "editor",
				document: {
					title: fixture.title,
					markdown: fixture.markdown,
					documentId: "ai-syntax-matrix",
				},
			},
			{},
			(event) => {
				if (event.type === "text") text += event.text;
			},
			controller.signal,
		);
	} finally {
		clearTimeout(timer);
	}
	text = parseArguments(text).trim();
	const issues = auditInkbloomSyntax(text);
	if (issues.length) throw Error(`syntax audit failed: ${issues[0].message}`);
	if (!entry.match.test(text))
		throw Error(
			`expected ${entry.match} in ${JSON.stringify(text.slice(0, 500))}`,
		);
	if (/^```(?:markdown|md)\s*\n/i.test(text))
		throw Error("response is wrapped in an outer markdown fence");
	const preview = await fetch(previewUrl, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Origin: origin,
		},
		body: JSON.stringify({
			markdown: text,
			title: `${entry.family}[${entry.form}]`,
			format: "markdown",
			presentation: "gallery",
			documentId: "ai-syntax-matrix",
		}),
	});
	if (!preview.ok) {
		const detail = (await preview.text()).slice(0, 800);
		throw Error(
			`preview ${preview.status}: ${detail}; generated: ${text.slice(0, 1_200)}`,
		);
	}
	const body = await preview.json();
	if (
		typeof body?.html !== "string" ||
		!body.html.includes("studio-native-preview")
	)
		throw Error(
			`preview response is missing the Inkbloom shell; generated: ${text.slice(0, 1_200)}`,
		);
	return text;
}

async function mapLimit(items, limit, worker) {
	const results = new Array(items.length);
	let next = 0;
	async function lane() {
		for (;;) {
			const index = next++;
			if (index >= items.length) return;
			results[index] = await worker(items[index], index);
		}
	}
	await Promise.all(Array.from({ length: limit }, () => lane()));
	return results;
}

const only = (process.env.MATRIX_ONLY ?? "")
	.split(",")
	.map((value) => value.trim())
	.filter(Boolean);
const selected = only.length
	? requests.filter((entry) => only.includes(`${entry.family}[${entry.form}]`))
	: requests;

const results = await mapLimit(selected, 2, async (entry, index) => {
	const started = performance.now();
	try {
		const text = await generate(entry);
		return {
			...entry,
			ok: true,
			ms: Math.round(performance.now() - started),
			output: text.slice(0, 2_000),
		};
	} catch (error) {
		return {
			...entry,
			ok: false,
			ms: Math.round(performance.now() - started),
			error: error instanceof Error ? error.message : String(error),
		};
	} finally {
		process.stderr.write(
			`${index + 1}/${selected.length} ${entry.family}[${entry.form}]\n`,
		);
	}
});

const coverage = syntaxKnowledgeSummary();
const serializable = results.map(({ match, prompt, ...entry }) => entry);
const passed = results.filter((item) => item.ok).length;
const document = [
	"# Inkbloom AI 语法矩阵",
	"",
	`生成时间：${new Date().toISOString()}`,
	"",
	`- manifest：${coverage.familyCount} families / ${coverage.formCount} forms / ${coverage.authoringExamples} authoring examples`,
	`- 真实模型：${connection.model}`,
	`- 通过：${passed}/${results.length}`,
	`- 原生预览：每个通过项均提交到 Inkbloom /__studio/preview/`,
	"",
	"| 家族 | 表单 | 结果 | 耗时 | 备注 |",
	"| --- | ---: | --- | ---: | --- |",
	...results.map(
		(entry) =>
			`| ${entry.family} | ${entry.form} | ${entry.ok ? "PASS" : "FAIL"} | ${entry.ms} ms | ${entry.ok ? "Inkbloom 原生预览通过" : String(entry.error).replaceAll("|", "\\|")} |`,
	),
	"",
	"完整模型输出仅保存在同目录 JSON 文件中；不包含供应商密钥。",
	"",
].join("\n");

await writeFile(
	resolve(root, "docs/studio-ai-syntax-matrix-2026-12-01.json"),
	JSON.stringify({ coverage, results: serializable }, null, 2),
	"utf8",
);
await writeFile(
	resolve(root, "docs/studio-ai-syntax-matrix-2026-12-01.md"),
	document,
	"utf8",
);
console.log(
	JSON.stringify({ passed, total: results.length, coverage }, null, 2),
);
if (passed !== results.length) process.exitCode = 1;
