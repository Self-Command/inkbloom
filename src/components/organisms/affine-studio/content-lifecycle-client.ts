import { url } from "@utils/url-utils";
import type { StudioContentKind } from "./types";

interface ApiError {
	error?: { message?: string; code?: string };
}

export interface LifecycleFileState {
	path: string;
	exists: boolean;
	content: string;
	sha256: string | null;
}

export interface LifecycleTrashEntry {
	id: string;
	path: string;
	deletedAt: string;
	size: number;
}

export interface LifecycleHistoryPreview {
	sha: string;
	path: string;
	content: string;
	currentContent: string | null;
	currentHash: string | null;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(url(path), {
		...init,
		headers: {
			...(init?.body ? { "Content-Type": "application/json" } : {}),
			...init?.headers,
		},
	});
	const result = (await response.json().catch(() => ({}))) as ApiError & T;
	if (!response.ok)
		throw new Error(
			result.error?.message || `${response.status} ${response.statusText}`,
		);
	return result;
}

export const lifecycleFile = (path: string): Promise<LifecycleFileState> =>
	request<LifecycleFileState>(
		`/__studio/content/file?${new URLSearchParams({ path })}`,
	);

export const lifecycleCreateContent = (input: {
	kind: StudioContentKind;
	title: string;
	slug: string;
}): Promise<{
	path: string;
	kind: StudioContentKind;
	slug: string;
	docId: string;
}> =>
	request<{
		path: string;
		kind: StudioContentKind;
		slug: string;
		docId: string;
	}>("/__studio/content/create-content", {
		method: "POST",
		body: JSON.stringify(input),
	});

export const lifecycleWrite = (input: {
	path: string;
	content: string;
	create?: boolean;
	expectedHash?: string;
}): Promise<{ path: string; sha256: string; created: boolean }> =>
	request<{ path: string; sha256: string; created: boolean }>(
		"/__studio/content/write",
		{
			method: "POST",
			body: JSON.stringify(input),
		},
	);

export const lifecycleRename = (input: {
	path: string;
	newPath: string;
	expectedHash: string;
}): Promise<{ path: string; newPath: string }> =>
	request<{ path: string; newPath: string }>("/__studio/content/rename", {
		method: "POST",
		body: JSON.stringify(input),
	});

export const lifecycleDelete = async (
	path: string,
): Promise<{ path: string; trashId: string; recoverable: true }> => {
	const current = await lifecycleFile(path);
	if (!current.exists || !current.sha256)
		throw new Error("文件不存在或无法读取");
	return request<{ path: string; trashId: string; recoverable: true }>(
		"/__studio/content/delete",
		{
			method: "POST",
			body: JSON.stringify({
				path,
				expectedHash: current.sha256,
			}),
		},
	);
};

export const lifecycleTrash = (): Promise<{ entries: LifecycleTrashEntry[] }> =>
	request<{ entries: LifecycleTrashEntry[] }>("/__studio/content/trash");

export const lifecycleRestore = (
	trashId: string,
): Promise<{ path: string; restored: true }> =>
	request<{ path: string; restored: true }>("/__studio/content/restore", {
		method: "POST",
		body: JSON.stringify({ trashId }),
	});

export const lifecycleHistoryPreview = (
	sha: string,
	path: string,
): Promise<LifecycleHistoryPreview> =>
	request<LifecycleHistoryPreview>(
		`/__studio/content/history-preview?${new URLSearchParams({
			sha,
			path,
		})}`,
	);

export const lifecycleRestoreHistory = (input: {
	sha: string;
	path: string;
	expectedHash: string | null;
}): Promise<{ path: string; sha: string; restored: true }> =>
	request<{ path: string; sha: string; restored: true }>(
		"/__studio/content/restore-history",
		{
			method: "POST",
			body: JSON.stringify(input),
		},
	);
