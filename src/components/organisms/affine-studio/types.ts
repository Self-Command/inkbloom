export interface StudioDocument {
	id: string;
	kind?: StudioContentKind;
	collection?: StudioContentCollection;
	sourcePath?: string;
	/** SHA-256 of the last persisted source file, used for optimistic writes. */
	sourceHash?: string;
	capabilities?: StudioContentCapabilities;
	title: string;
	slug: string;
	markdown: string;
	category: string;
	tags: string[];
	updatedAt: string;
	status: "published" | "draft";
	pinned?: boolean;
	published?: string;
	publishedAt?: string;
	updated?: string;
	description?: string;
	image?: string;
	series?: string;
	seriesOrder?: number;
	comment?: boolean;
	encrypted?: boolean;
	password?: string;
	passwordHint?: string;
	permalink?: string;
	alias?: string;
	lang?: string;
	license?: string | StudioLicenseOverride;
	hideHomeContent?: boolean;
	frontmatterData?: Record<string, unknown>;
	cover?: string;
	format?: "markdown" | "mdx";
	frontmatter?: string;
}
export type StudioContentKind = "post" | "moment" | "series" | "page";
export type StudioContentCollection = "posts" | "moments" | "series" | "spec";
export interface StudioContentCapabilities {
	markdown: boolean;
	mdx: boolean;
	media: boolean;
	encryption: boolean;
	draft: boolean;
	published: boolean;
}
export interface StudioLicenseOverride {
	enable?: boolean;
	name?: string;
	url?: string;
	author?:
		| string
		| {
				name?: string;
				url?: string;
		  };
	source?: string;
	[key: string]: unknown;
}
export interface StudioFile {
	path: string;
	content: string;
	kind: "markdown" | "config" | "image" | "code";
	size: number;
	binary?: boolean;
	lastCommit?: StudioCommitSummary;
}
export interface StudioCommitSummary {
	sha: string;
	shortSha: string;
	message: string;
	author: string;
	date: string;
}
export interface StudioCommitFile {
	path: string;
	status: string;
	additions: number;
	deletions: number;
	patch: string;
	binary?: boolean;
	truncated?: boolean;
}
export interface StudioCommit extends StudioCommitSummary {
	files: StudioCommitFile[];
	parent?: string;
}
export interface StudioRepositoryInfo {
	owner: string;
	name: string;
	branch: string;
	head: string;
	branches?: string[];
}
export interface StudioPublishFile {
	path: string;
	originalPath?: string;
	status: string;
	staged: boolean;
	unstaged: boolean;
	untracked: boolean;
}
export interface StudioPublishStatus {
	branch: string;
	head: string;
	remote: string;
	upstream: string;
	ahead: number;
	behind: number;
	detached: boolean;
	clean: boolean;
	files: StudioPublishFile[];
	generatedAt: string;
}
export interface StudioPublishCommitResult {
	sha: string;
	shortSha: string;
	message: string;
	files: string[];
	status: StudioPublishStatus;
}
export interface StudioPublishPushResult {
	output: string;
	status: StudioPublishStatus;
}
export interface StudioPublishWriteResult {
	path: string;
	sha256: string;
	created: boolean;
	status: StudioPublishStatus;
}
export interface StudioPageProps {
	documents: StudioDocument[];
	files: StudioFile[];
	previewUrl: string;
	commits?: StudioCommit[];
	repo?: StudioRepositoryInfo;
}
export type { StudioView } from "./studio-views";
