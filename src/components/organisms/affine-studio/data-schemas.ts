/**
 * Structural contracts for Inkbloom's TypeScript-backed data modules.
 *
 * This file intentionally contains no user-facing copy. The data workspace owns
 * field labels and help text through the site i18n dictionaries.
 */

export const studioDataModuleIds = [
	"friends",
	"projects",
	"skills",
	"devices",
	"games",
	"timeline",
	"compass",
	"anime",
	"music",
] as const;

export type StudioDataModuleId = (typeof studioDataModuleIds)[number];
export type StudioDataExportName =
	| `${Exclude<StudioDataModuleId, "music">}Data`
	| "musicTracks";

export type StudioDataFieldType =
	| "text"
	| "textarea"
	| "number"
	| "boolean"
	| "url"
	| "media"
	| "icon"
	| "string-array"
	| "object-array";

export type StudioDataMediaKind = "image" | "video" | "audio";

export interface StudioDataFieldDefinition {
	key: string;
	type: StudioDataFieldType;
	mediaKind?: StudioDataMediaKind;
	required?: boolean;
	min?: number;
	max?: number;
	integer?: boolean;
	itemFields?: readonly StudioDataFieldDefinition[];
}

export interface StudioDataModuleDefinition {
	id: StudioDataModuleId;
	sourcePath: `src/data/${StudioDataModuleId}.ts`;
	exportName: StudioDataExportName;
	titleField: string;
	fields: readonly StudioDataFieldDefinition[];
}

const id = (required = true): StudioDataFieldDefinition => ({
	key: "id",
	type: "number",
	required,
	integer: true,
	min: 1,
});

const tags: StudioDataFieldDefinition = {
	key: "tags",
	type: "string-array",
};

const enable: StudioDataFieldDefinition = {
	key: "enable",
	type: "boolean",
};

const featured: StudioDataFieldDefinition = {
	key: "featured",
	type: "boolean",
};

const icon: StudioDataFieldDefinition = {
	key: "icon",
	type: "icon",
};

const year: StudioDataFieldDefinition = {
	key: "year",
	type: "text",
};

const link: StudioDataFieldDefinition = {
	key: "link",
	type: "url",
};

const description: StudioDataFieldDefinition = {
	key: "description",
	type: "textarea",
};

const timelineLinks: StudioDataFieldDefinition = {
	key: "links",
	type: "object-array",
	itemFields: [
		{ key: "label", type: "text", required: true },
		{ key: "url", type: "url", required: true },
		{ key: "icon", type: "icon" },
	],
};

export const studioDataModules: readonly StudioDataModuleDefinition[] = [
	{
		id: "friends",
		sourcePath: "src/data/friends.ts",
		exportName: "friendsData",
		titleField: "title",
		fields: [
			id(),
			{ key: "title", type: "text", required: true },
			{ key: "imgurl", type: "media", mediaKind: "image", required: true },
			{ key: "desc", type: "textarea" },
			{ key: "siteurl", type: "url", required: true },
			tags,
		],
	},
	{
		id: "projects",
		sourcePath: "src/data/projects.ts",
		exportName: "projectsData",
		titleField: "title",
		fields: [
			enable,
			{ key: "key", type: "text", required: true },
			{ key: "title", type: "text", required: true },
			{ key: "summary", type: "textarea", required: true },
			{ key: "category", type: "text", required: true },
			{ key: "phase", type: "text", required: true },
			{ key: "technologies", type: "string-array" },
			icon,
			{ key: "cover", type: "media", mediaKind: "image" },
			{ key: "coverAlt", type: "text" },
			featured,
			{ key: "website", type: "url" },
			{ key: "repository", type: "url" },
			year,
		],
	},
	{
		id: "skills",
		sourcePath: "src/data/skills.ts",
		exportName: "skillsData",
		titleField: "name",
		fields: [
			{ key: "name", type: "text", required: true },
			{ key: "description", type: "textarea", required: true },
			icon,
			{ key: "category", type: "text", required: true },
			{ key: "level", type: "text", required: true },
		],
	},
	{
		id: "devices",
		sourcePath: "src/data/devices.ts",
		exportName: "devicesData",
		titleField: "name",
		fields: [
			enable,
			{ key: "id", type: "text", required: true },
			{ key: "name", type: "text", required: true },
			{ key: "brand", type: "text", required: true },
			{ key: "category", type: "text", required: true },
			{ key: "status", type: "text", required: true },
			{ key: "specs", type: "text", required: true },
			{
				key: "specDetails",
				type: "object-array",
				itemFields: [
					{ key: "key", type: "text", required: true },
					{ key: "label", type: "text", required: true },
					{ key: "value", type: "text", required: true },
				],
			},
			{ key: "description", type: "textarea", required: true },
			{ key: "image", type: "media", mediaKind: "image" },
			icon,
			link,
			featured,
			year,
		],
	},
	{
		id: "games",
		sourcePath: "src/data/games.ts",
		exportName: "gamesData",
		titleField: "name",
		fields: [
			enable,
			{ key: "id", type: "text", required: true },
			{ key: "name", type: "text", required: true },
			{ key: "developer", type: "text", required: true },
			{ key: "category", type: "text", required: true },
			{ key: "status", type: "text", required: true },
			{ key: "cover", type: "media", mediaKind: "image" },
			icon,
			{ key: "rating", type: "number", min: 0, max: 5 },
			{ key: "hours", type: "number", min: 0, integer: true },
			{ key: "platform", type: "text" },
			year,
			tags,
			{ key: "description", type: "textarea", required: true },
			link,
			featured,
		],
	},
	{
		id: "timeline",
		sourcePath: "src/data/timeline.ts",
		exportName: "timelineData",
		titleField: "title",
		fields: [
			enable,
			{ key: "title", type: "text", required: true },
			{ key: "date", type: "text", required: true },
			{ key: "category", type: "text" },
			{ key: "subtitle", type: "text" },
			{ key: "location", type: "text" },
			description,
			{ key: "highlights", type: "string-array" },
			tags,
			timelineLinks,
			icon,
			featured,
		],
	},
	{
		id: "compass",
		sourcePath: "src/data/compass.ts",
		exportName: "compassData",
		titleField: "name",
		fields: [
			{ key: "key", type: "text", required: true },
			{ key: "name", type: "text", required: true },
			icon,
			{ key: "blurb", type: "textarea" },
			{
				key: "entries",
				type: "object-array",
				required: true,
				itemFields: [
					{ key: "label", type: "text", required: true },
					{ key: "href", type: "url", required: true },
					{ key: "note", type: "text" },
					{ key: "icon", type: "icon" },
					{ key: "image", type: "media", mediaKind: "image" },
				],
			},
		],
	},
	{
		id: "anime",
		sourcePath: "src/data/anime.ts",
		exportName: "animeData",
		titleField: "title",
		fields: [
			{ key: "title", type: "text", required: true },
			{ key: "cover", type: "media", mediaKind: "image" },
			{ key: "link", type: "url" },
			{ key: "status", type: "text", required: true },
			{ key: "rating", type: "number", min: 0, max: 10 },
			{ key: "description", type: "textarea" },
			{ key: "year", type: "text", required: true },
			{ key: "studio", type: "text" },
			{ key: "genres", type: "string-array", required: true },
		],
	},
	{
		id: "music",
		sourcePath: "src/data/music.ts",
		exportName: "musicTracks",
		titleField: "title",
		fields: [
			{ key: "id", type: "text", required: true },
			{ key: "title", type: "text", required: true },
			{ key: "artist", type: "text" },
			{
				key: "source",
				type: "media",
				mediaKind: "audio",
				required: true,
			},
			{ key: "cover", type: "media", mediaKind: "image" },
			{ key: "duration", type: "number", min: 0 },
		],
	},
];

export function studioDataModuleDefinition(
	id: StudioDataModuleId,
): StudioDataModuleDefinition {
	const definition = studioDataModules.find((module) => module.id === id);
	if (!definition) throw new Error(`Unknown Studio data module: ${id}`);
	return definition;
}

export function fieldDefinitionsFor(
	definition: StudioDataModuleDefinition,
): Map<string, StudioDataFieldDefinition> {
	return new Map(definition.fields.map((field) => [field.key, field]));
}
