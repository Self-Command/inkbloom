import {
	Document,
	isMap,
	isScalar,
	parse,
	parseDocument,
	stringify,
} from "yaml";

export type FrontmatterPropertyKind =
	| "text"
	| "number"
	| "boolean"
	| "date"
	| "list"
	| "object"
	| "link"
	| "image"
	| "secret";

export type FrontmatterPropertyRow = {
	key: string;
	label: string;
	kind: FrontmatterPropertyKind;
	value: unknown;
	sensitive: boolean;
};

export type FrontmatterPropertyType =
	| "text"
	| "number"
	| "boolean"
	| "date"
	| "list"
	| "link"
	| "image"
	| "object";

export const frontmatterPropertyTypeOptions: ReadonlyArray<{
	type: FrontmatterPropertyType;
	label: string;
	emptyValue: unknown;
}> = [
	{ type: "text", label: "文本", emptyValue: "" },
	{ type: "number", label: "数字", emptyValue: null },
	{ type: "boolean", label: "复选框", emptyValue: false },
	{ type: "date", label: "日期", emptyValue: "" },
	{ type: "list", label: "标签", emptyValue: [] },
	{ type: "link", label: "链接", emptyValue: "" },
	{ type: "image", label: "图片", emptyValue: "" },
	{ type: "object", label: "对象", emptyValue: {} },
];

const secretKeys = new Set([
	"password",
	"password",
	"passwordHash",
	"password_hash",
	"secret",
	"token",
	"apiKey",
	"api_key",
	"privateKey",
	"private_key",
]);

const fencedFrontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

function frontmatterBody(frontmatter?: string): string {
	if (!frontmatter) return "";
	return (
		fencedFrontmatter.exec(frontmatter)?.[1] ??
		frontmatter
			.replace(/^---\r?\n/, "")
			.replace(/\r?\n---\s*$/, "")
			.trimEnd()
	);
}

function parseFrontmatterData(frontmatter?: string): Record<string, unknown> {
	if (!frontmatter) return {};
	const body = frontmatterBody(frontmatter);
	if (!body.trim()) return {};
	try {
		const value: unknown = parse(body);
		if (
			value &&
			typeof value === "object" &&
			!Array.isArray(value) &&
			!(value instanceof Date)
		)
			return value as Record<string, unknown>;
	} catch {
		/* Invalid YAML is shown as an empty property panel. */
	}
	return {};
}

function parseEditableDocument(frontmatter?: string): Document.Parsed {
	const document = parseDocument(frontmatterBody(frontmatter), {
		prettyErrors: false,
		keepSourceTokens: true,
	});
	if (document.errors.length) throw document.errors[0];
	if (document.contents == null)
		document.contents = document.createNode(
			{},
		) as unknown as typeof document.contents;
	if (!isMap(document.contents))
		throw new TypeError("Frontmatter must be a YAML mapping");
	return document;
}

function stringifyEditableDocument(document: Document.Parsed): string {
	const body = document.toString({ lineWidth: 0, indent: 2 }).trimEnd();
	return `---\n${body}\n---`;
}

function mutateFrontmatter(
	frontmatter: string | undefined,
	mutate: (document: Document.Parsed) => void,
): string {
	const document = parseEditableDocument(frontmatter);
	mutate(document);
	return stringifyEditableDocument(document);
}

function mappingPairs(document: Document.Parsed) {
	if (!isMap(document.contents)) return [];
	return document.contents.items;
}

function pairKey(pair: unknown): string | undefined {
	const key = (pair as { key?: unknown } | null)?.key;
	if (isScalar(key)) return String(key.value);
	return undefined;
}

const labels: Record<string, string> = {
	title: "标题",
	description: "描述",
	published: "发布日期",
	publishedAt: "定时发布",
	updated: "更新时间",
	tags: "标签",
	category: "分类",
	series: "系列",
	seriesOrder: "系列排序",
	status: "状态",
	draft: "草稿",
	pinned: "置顶",
	comment: "评论",
	image: "封面",
	cover: "封面",
	alias: "别名",
	aliases: "别名",
	permalink: "固定链接",
	lang: "语言",
	license: "版权",
	encrypted: "加密",
	passwordHint: "密码提示",
	hideHomeContent: "首页隐藏正文",
};

const isoDate = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?)?$/;
const imagePath = /\.(?:avif|gif|jpe?g|png|svg|webp)(?:[?#].*)?$/i;
const linkValue = /^(?:https?:|mailto:|\/|#)/i;
const booleanKeys = new Set([
	"draft",
	"comment",
	"pinned",
	"encrypted",
	"hideHomeContent",
	"checkbox",
]);
const numberKeys = new Set(["seriesOrder", "number"]);
const dateKeys = new Set([
	"published",
	"publishedAt",
	"updated",
	"updatedAt",
	"date",
]);

export function isSensitiveFrontmatterKey(key: string): boolean {
	return secretKeys.has(key);
}

export function containsSensitiveFrontmatterValue(value: unknown): boolean {
	if (Array.isArray(value)) return value.some(containsSensitiveFrontmatterValue);
	if (!value || typeof value !== "object" || value instanceof Date)
		return false;
	return Object.entries(value).some(
		([key, entry]) =>
			isSensitiveFrontmatterKey(key) ||
			containsSensitiveFrontmatterValue(entry),
	);
}

export function frontmatterParseError(frontmatter?: string): boolean {
	if (!frontmatter) return false;
	const body =
		fencedFrontmatter.exec(frontmatter)?.[1] ??
		frontmatter
			.replace(/^---\r?\n/, "")
			.replace(/\r?\n---\s*$/, "")
			.trimEnd();
	if (!body.trim()) return false;
	try {
		const value: unknown = parse(body);
		return (
			value != null &&
			(typeof value !== "object" || Array.isArray(value))
		);
	} catch {
		return true;
	}
}

export function labelForFrontmatterKey(key: string): string {
	if (isSensitiveFrontmatterKey(key)) return "访问密码";
	return labels[key] ?? key;
}

function normalizedList(value: unknown): unknown[] {
	if (Array.isArray(value)) return value;
	if (typeof value !== "string") return [];
	return value
		.split(/[\s,，]+/u)
		.map((item) => item.replace(/^#/, "").trim())
		.filter(Boolean);
}

function propertyKind(
	key: string,
	value: unknown,
): FrontmatterPropertyKind {
	if (isSensitiveFrontmatterKey(key)) return "secret";
	if (key === "image" || key === "cover") return "image";
	if (key === "link" || key === "url" || key === "website") return "link";
	if (Array.isArray(value) || key === "tags" || key === "alias" || key === "aliases")
		return "list";
	if (typeof value === "boolean") return "boolean";
	if (typeof value === "number") return "number";
	if (value && typeof value === "object") return "object";
	if (value === "" || value == null) {
		if (booleanKeys.has(key)) return "boolean";
		if (numberKeys.has(key)) return "number";
		if (dateKeys.has(key)) return "date";
	}
	if (typeof value === "string") {
		if (isoDate.test(value.trim())) return "date";
		if (linkValue.test(value) && !imagePath.test(value)) return "link";
		return "text";
	}
	if (booleanKeys.has(key)) return "boolean";
	if (numberKeys.has(key)) return "number";
	if (dateKeys.has(key)) return "date";
	return "text";
}

export function frontmatterPropertyRows(
	frontmatter?: string,
): FrontmatterPropertyRow[] {
	const data = parseFrontmatterData(frontmatter);
	const keys = Object.keys(data);
	if (keys.length === 0) return [];
	return keys.map((key) => {
		const sensitive = isSensitiveFrontmatterKey(key);
		const value = sensitive
			? undefined
			: key === "tags" || key === "alias" || key === "aliases"
				? normalizedList(data[key])
				: data[key];
		return {
			key,
			label: labelForFrontmatterKey(key),
			kind: propertyKind(key, value),
			value,
			sensitive:
				sensitive ||
				(!sensitive && containsSensitiveFrontmatterValue(data[key])),
		};
	});
}

export function formatFrontmatterDate(value: string): string {
	const candidate = value.includes("T")
		? value
		: value.includes(" ")
			? value.replace(" ", "T")
			: `${value}T00:00:00`;
	const date = new Date(candidate);
	if (Number.isNaN(date.getTime())) return value;
	const hasTime = /[T ]\d{2}:\d{2}/.test(value);
	return new Intl.DateTimeFormat("zh-CN", {
		year: "numeric",
		month: "short",
		day: "numeric",
		...(hasTime ? { hour: "2-digit", minute: "2-digit" } : {}),
	}).format(date);
}

export function isFrontmatterImage(value: string): boolean {
	return imagePath.test(value);
}

export function redactFrontmatterValue(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(redactFrontmatterValue);
	if (!value || typeof value !== "object" || value instanceof Date) return value;
	return Object.fromEntries(
		Object.entries(value)
			.filter(([key]) => !isSensitiveFrontmatterKey(key))
			.map(([key, entry]) => [key, redactFrontmatterValue(entry)]),
	);
}

export function publicFrontmatterSource(frontmatter?: string): string {
	const data = redactFrontmatterValue(parseFrontmatterData(frontmatter));
	const body = stringify(data, {
		lineWidth: 0,
		indent: 2,
	}).trimEnd();
	return body ? `---\n${body}\n---` : "";
}

export function defaultFrontmatterValue(
	type: FrontmatterPropertyType,
): unknown {
	return frontmatterPropertyTypeOptions.find((option) => option.type === type)
		?.emptyValue;
}

export function uniqueFrontmatterPropertyKey(
	frontmatter: string | undefined,
	base: string,
): string {
	const data = parseFrontmatterData(frontmatter);
	let key = base;
	let index = 2;
	while (Object.hasOwn(data, key)) key = `${base}${index++}`;
	return key;
}

export function setFrontmatterProperty(
	frontmatter: string | undefined,
	key: string,
	value: unknown,
): string {
	return mutateFrontmatter(frontmatter, (document) => {
		if (value === undefined) document.delete(key);
		else document.set(key, value);
	});
}

export function addFrontmatterProperty(
	frontmatter: string | undefined,
	type: FrontmatterPropertyType,
): { key: string; frontmatter: string } {
	const base =
		type === "boolean"
			? "checkbox"
			: type === "list"
				? "tags"
				: type === "object"
					? "metadata"
					: type;
	const key = uniqueFrontmatterPropertyKey(frontmatter, base);
	return {
		key,
		frontmatter: setFrontmatterProperty(
			frontmatter,
			key,
			defaultFrontmatterValue(type),
		),
	};
}

export function renameFrontmatterProperty(
	frontmatter: string | undefined,
	key: string,
	nextKey: string,
): string {
	const normalized = nextKey.trim();
	if (!normalized || normalized === key) return frontmatter ?? "---\n---";
	return mutateFrontmatter(frontmatter, (document) => {
		const pairs = mappingPairs(document);
		if (pairs.some((pair) => pairKey(pair) === normalized))
			throw new Error("属性名已存在");
		const pair = pairs.find((entry) => pairKey(entry) === key);
		if (!pair) throw new Error("属性不存在");
		if (isScalar(pair.key)) pair.key.value = normalized;
		else
			pair.key = document.createNode(
				normalized,
			) as unknown as typeof pair.key;
	});
}

export function removeFrontmatterProperty(
	frontmatter: string | undefined,
	key: string,
): string {
	return mutateFrontmatter(frontmatter, (document) => {
		document.delete(key);
	});
}

export function reorderFrontmatterProperty(
	frontmatter: string | undefined,
	sourceKey: string,
	targetKey: string,
	edge: "before" | "after",
): string {
	if (sourceKey === targetKey) return frontmatter ?? "---\n---";
	return mutateFrontmatter(frontmatter, (document) => {
		const pairList = [...mappingPairs(document)];
		const sourceIndex = pairList.findIndex(
			(pair) => pairKey(pair) === sourceKey,
		);
		if (
			sourceIndex < 0 ||
			!pairList.some((pair) => pairKey(pair) === targetKey)
		)
			return;
		const [source] = pairList.splice(sourceIndex, 1);
		const afterSourceRemoval = pairList.findIndex(
			(pair) => pairKey(pair) === targetKey,
		);
		const insertAt =
			afterSourceRemoval + (edge === "after" ? 1 : 0);
		pairList.splice(insertAt, 0, source);
		const map = document.contents;
		if (isMap(map)) map.items = pairList;
	});
}
