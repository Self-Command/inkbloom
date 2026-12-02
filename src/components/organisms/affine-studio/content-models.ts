import Key from "@i18n/i18nKey";
import type {
	StudioContentCapabilities,
	StudioContentCollection,
	StudioContentKind,
} from "./types";

export interface StudioContentKindDefinition {
	id: StudioContentKind;
	labelKey: Key;
	collection: StudioContentCollection;
	icon: string;
	capabilities: StudioContentCapabilities;
}

const markdownCapabilities: StudioContentCapabilities = {
	markdown: true,
	mdx: true,
	media: false,
	encryption: false,
	draft: true,
	published: true,
};

export const studioContentKinds: readonly StudioContentKindDefinition[] = [
	{
		id: "post",
		labelKey: Key.asCPosts,
		collection: "posts",
		icon: "doc",
		capabilities: { ...markdownCapabilities, media: true, encryption: true },
	},
	{
		id: "moment",
		labelKey: Key.moments,
		collection: "moments",
		icon: "edit",
		capabilities: { ...markdownCapabilities, media: true, encryption: true },
	},
	{
		id: "series",
		labelKey: Key.series,
		collection: "series",
		icon: "book",
		capabilities: { ...markdownCapabilities, mdx: false },
	},
	{
		id: "page",
		labelKey: Key.asCPages,
		collection: "spec",
		icon: "doc",
		capabilities: { ...markdownCapabilities, mdx: false, draft: false },
	},
];

export function contentKindDefinition(
	kind: StudioContentKind | undefined,
): StudioContentKindDefinition {
	return (
		studioContentKinds.find((candidate) => candidate.id === kind) ??
		studioContentKinds[0]
	);
}

export function contentCapabilitiesFor(
	kind: StudioContentKind,
): StudioContentCapabilities {
	return contentKindDefinition(kind).capabilities;
}
