export const STUDIO_VIEW_LANGUAGES = [
	"en",
	"zh_cn",
	"zh_tw",
	"ja",
	"ko",
	"es",
	"id",
	"vi",
	"th",
	"tr",
] as const;

export type StudioViewLanguage = (typeof STUDIO_VIEW_LANGUAGES)[number];
export type StudioViewShell = "workspace" | "fullscreen";

export interface StudioViewDefinition<Id extends string = string> {
	readonly id: Id;
	readonly segment: string | null;
	readonly path: string;
	readonly icon: string;
	readonly shell: StudioViewShell;
	readonly navigation: boolean;
	readonly order: number;
	readonly workspaceCrumb: boolean;
	readonly labels: Readonly<Record<StudioViewLanguage, string>>;
}

export type StudioView =
	| "content"
	| "write"
	| "data"
	| "ai"
	| "files"
	| "history"
	| "settings";

export const studioViews: readonly [
	StudioViewDefinition<"content">,
	StudioViewDefinition<"write">,
	StudioViewDefinition<"data">,
	StudioViewDefinition<"ai">,
	StudioViewDefinition<"files">,
	StudioViewDefinition<"history">,
	StudioViewDefinition<"settings">,
] = [
	{
		id: "content",
		segment: null,
		path: "/studio/",
		icon: "doc",
		shell: "workspace",
		navigation: true,
		order: 10,
		workspaceCrumb: false,
		labels: {
			en: "Content",
			zh_cn: "内容",
			zh_tw: "內容",
			ja: "内容",
			ko: "콘텐츠",
			es: "Contenido",
			id: "Konten",
			vi: "Nội dung",
			th: "เนื้อหา",
			tr: "İçerik",
		},
	},
	{
		id: "write",
		segment: "write",
		path: "/studio/write/",
		icon: "edit",
		shell: "workspace",
		navigation: true,
		order: 20,
		workspaceCrumb: true,
		labels: {
			en: "Write",
			zh_cn: "写作",
			zh_tw: "寫作",
			ja: "執筆",
			ko: "글쓰기",
			es: "Escribir",
			id: "Tulis",
			vi: "Viết",
			th: "เขียน",
			tr: "Yaz",
		},
	},
	{
		id: "data",
		segment: "data",
		path: "/studio/data/",
		icon: "filter",
		shell: "workspace",
		navigation: true,
		order: 30,
		workspaceCrumb: false,
		labels: {
			en: "Data",
			zh_cn: "数据",
			zh_tw: "資料",
			ja: "データ",
			ko: "데이터",
			es: "Datos",
			id: "Data",
			vi: "Dữ liệu",
			th: "ข้อมูล",
			tr: "Veri",
		},
	},
	{
		id: "ai",
		segment: "ai",
		path: "/studio/ai/",
		icon: "ai",
		shell: "fullscreen",
		navigation: true,
		order: 40,
		workspaceCrumb: false,
		labels: {
			en: "AI",
			zh_cn: "AI",
			zh_tw: "AI",
			ja: "AI",
			ko: "AI",
			es: "IA",
			id: "AI",
			vi: "AI",
			th: "AI",
			tr: "AI",
		},
	},
	{
		id: "files",
		segment: "files",
		path: "/studio/files/",
		icon: "folder",
		shell: "workspace",
		navigation: true,
		order: 50,
		workspaceCrumb: false,
		labels: {
			en: "Files",
			zh_cn: "文件",
			zh_tw: "檔案",
			ja: "ファイル",
			ko: "파일",
			es: "Archivos",
			id: "Berkas",
			vi: "Tệp",
			th: "ไฟล์",
			tr: "Dosya",
		},
	},
	{
		id: "history",
		segment: "history",
		path: "/studio/history/",
		icon: "history",
		shell: "workspace",
		navigation: true,
		order: 60,
		workspaceCrumb: false,
		labels: {
			en: "History",
			zh_cn: "历史",
			zh_tw: "歷史",
			ja: "履歴",
			ko: "기록",
			es: "Historial",
			id: "Riwayat",
			vi: "Lịch sử",
			th: "ประวัติ",
			tr: "Geçmiş",
		},
	},
	{
		id: "settings",
		segment: "settings",
		path: "/studio/settings/",
		icon: "settings",
		shell: "workspace",
		navigation: true,
		order: 70,
		workspaceCrumb: false,
		labels: {
			en: "Settings",
			zh_cn: "设置",
			zh_tw: "設定",
			ja: "設定",
			ko: "설정",
			es: "Ajustes",
			id: "Setelan",
			vi: "Cài đặt",
			th: "ตั้งค่า",
			tr: "Ayarlar",
		},
	},
];

type StudioNavigationView = StudioViewDefinition<StudioView> & {
	readonly id: StudioView;
};

const languageAliases: Readonly<Record<string, StudioViewLanguage>> = {
	en: "en",
	en_us: "en",
	en_gb: "en",
	zh: "zh_cn",
	zh_cn: "zh_cn",
	zh_cn_simplified: "zh_cn",
	zh_tw: "zh_tw",
	zh_hk: "zh_tw",
	ja: "ja",
	ja_jp: "ja",
	ko: "ko",
	ko_kr: "ko",
	es: "es",
	id: "id",
	vi: "vi",
	th: "th",
	tr: "tr",
};

const viewsById = new Map<string, StudioViewDefinition>(
	studioViews.map((view) => [view.id, view]),
);
const viewsBySegment = new Map<string, StudioViewDefinition>(
	studioViews
		.filter((view) => view.segment !== null)
		.map((view) => [view.segment as string, view]),
);

function assertUnique(label: string, values: readonly string[]): void {
	const seen = new Set<string>();
	for (const value of values) {
		if (!value) throw new Error(`Studio view registry: empty ${label}`);
		if (seen.has(value))
			throw new Error(`Studio view registry: duplicate ${label} "${value}"`);
		seen.add(value);
	}
}

export function assertStudioViewRegistry(
	views: readonly StudioViewDefinition[] = studioViews,
): void {
	assertUnique(
		"id",
		views.map((view) => view.id),
	);
	assertUnique(
		"segment",
		views.flatMap((view) => (view.segment === null ? [] : [view.segment])),
	);
	assertUnique(
		"path",
		views.map((view) => view.path),
	);
	assertUnique(
		"navigation order",
		views.filter((view) => view.navigation).map((view) => String(view.order)),
	);
	for (const view of views) {
		if (!view.path.startsWith("/studio/"))
			throw new Error(`Studio view registry: invalid path for ${view.id}`);
		if (view.path !== "/studio/" && view.segment === null)
			throw new Error(`Studio view registry: missing segment for ${view.id}`);
		if (view.path === "/studio/" && view.segment !== null)
			throw new Error("Studio view registry: root view must omit its segment");
		for (const language of STUDIO_VIEW_LANGUAGES) {
			if (!view.labels[language].trim())
				throw new Error(
					`Studio view registry: ${view.id} is missing ${language} label`,
				);
		}
	}
}

assertStudioViewRegistry();

export const studioNavigationViews: readonly StudioNavigationView[] = [
	...studioViews,
]
	.filter((view) => view.navigation)
	.sort((left, right) => left.order - right.order) as StudioNavigationView[];

export function isStudioView(value: unknown): value is StudioView {
	return typeof value === "string" && viewsById.has(value);
}

export function getStudioView<View extends StudioView>(
	view: View,
): StudioViewDefinition & { readonly id: View } {
	const definition = viewsById.get(view);
	if (!definition) throw new Error(`Unknown Studio view "${String(view)}"`);
	return definition as StudioViewDefinition & { readonly id: View };
}

export function studioViewForSegment(
	segment: string | undefined,
): StudioViewDefinition | undefined {
	if (segment === undefined || segment === "") return viewsById.get("content");
	return viewsBySegment.get(segment);
}

export function studioViewLabel(view: StudioView, language: string): string {
	const definition = getStudioView(view);
	const normalized = language.trim().toLowerCase().replaceAll("-", "_");
	const languageKey = languageAliases[normalized] ?? "en";
	return definition.labels[languageKey] ?? definition.labels.en;
}

export function studioViewPath(view: StudioView): string {
	return getStudioView(view).path;
}

export function studioStaticRouteEntries(): readonly {
	params: { view: string | undefined };
	props: { view: StudioView };
}[] {
	return studioViews.map((view) => ({
		params: { view: view.segment ?? undefined },
		props: { view: view.id },
	}));
}
