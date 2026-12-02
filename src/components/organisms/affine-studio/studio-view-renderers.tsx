import type { ComponentType } from "react";
import { ContentView } from "./ContentView";
import { DataWorkspace } from "./DataWorkspace";
import { FilesView } from "./FilesView";
import { HistoryView } from "./HistoryView";
import LibreChatView from "./LibreChatView";
import { SettingsView } from "./SettingsView";
import type { StudioPageProps, StudioView } from "./types";
import WriteView from "./WriteView";

const ContentStudioView = (props: StudioPageProps) => (
	<ContentView {...props} />
);
const DataStudioView = (_props: StudioPageProps) => <DataWorkspace />;
const WriteStudioView = (props: StudioPageProps) => <WriteView {...props} />;
const AiStudioView = (_props: StudioPageProps) => <LibreChatView />;
const FilesStudioView = (props: StudioPageProps) => <FilesView {...props} />;
const HistoryStudioView = (props: StudioPageProps) => (
	<HistoryView {...props} />
);
const SettingsStudioView = (props: StudioPageProps) => (
	<SettingsView {...props} />
);

/**
 * The renderer registry is the only place where a Studio view id is paired
 * with a React implementation. The `Record<StudioView, ...>` annotation makes
 * a missing renderer a type error when a new view descriptor is added.
 */
export const studioViewRenderers: Record<
	StudioView,
	ComponentType<StudioPageProps>
> = {
	content: ContentStudioView,
	data: DataStudioView,
	write: WriteStudioView,
	ai: AiStudioView,
	files: FilesStudioView,
	history: HistoryStudioView,
	settings: SettingsStudioView,
};
