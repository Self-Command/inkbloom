import {
	Button,
	Checkbox,
	Icon,
	IconButton,
} from "@components/molecules/affine/ui";
import Key from "@i18n/i18nKey";
import { url } from "@utils/url-utils";
import {
	type ReactElement,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from "react";
import { studioText as i18n } from "./studio-locale";
import type {
	StudioPublishCommitResult,
	StudioPublishFile,
	StudioPublishPushResult,
	StudioPublishStatus,
	StudioPublishWriteResult,
} from "./types";
import "./publish-panel.css";

const t = (key: Key, values: Record<string, string | number> = {}) =>
	Object.entries(values).reduce(
		(text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
		i18n(key),
	);

interface PublishFileResponse {
	path: string;
	exists: boolean;
	content: string;
	sha256: string | null;
}

export interface PublishPanelProps {
	path?: string;
	content?: string;
	onSaved?: (result: StudioPublishWriteResult) => void;
	onCommitted?: (result: StudioPublishCommitResult) => void;
	onPushed?: (result: StudioPublishPushResult) => void;
}

async function request<T>(action: string, init?: RequestInit): Promise<T> {
	const response = await fetch(url(`/__studio/publish/${action}`), {
		credentials: "same-origin",
		...init,
	});
	const result: unknown = await response.json().catch(() => null);
	if (!response.ok) {
		const message =
			result &&
			typeof result === "object" &&
			"error" in result &&
			typeof result.error === "string"
				? result.error
				: `${t(Key.asPError)} (${response.status})`;
		throw new Error(message);
	}
	return result as T;
}

const shortHead = (head: string) => (head ? head.slice(0, 8) : "—");

function fileBadges(file: StudioPublishFile): string[] {
	const badges: string[] = [];
	if (file.untracked) badges.push(t(Key.asPUntracked));
	else {
		if (file.staged) badges.push(t(Key.asPStaged));
		if (file.unstaged) badges.push(t(Key.asPUnstaged));
	}
	return badges;
}

export function PublishPanel({
	path,
	content,
	onSaved,
	onCommitted,
	onPushed,
}: PublishPanelProps): ReactElement {
	const [status, setStatus] = useState<StudioPublishStatus | null>(null);
	const [file, setFile] = useState<PublishFileResponse | null>(null);
	const [selected, setSelected] = useState<Set<string>>(() => new Set());
	const [message, setMessage] = useState("");
	const [setUpstream, setSetUpstream] = useState(false);
	const [busy, setBusy] = useState<
		"status" | "save" | "commit" | "push" | null
	>(null);
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");

	const refresh = useCallback(
		async (quiet = false) => {
			if (!quiet) setBusy("status");
			if (!quiet) setError("");
			try {
				const [nextStatus, nextFile] = await Promise.all([
					request<StudioPublishStatus>("status"),
					path
						? request<PublishFileResponse>(
								`file?${new URLSearchParams({ path })}`,
							).catch(() => null)
						: Promise.resolve(null),
				]);
				setStatus(nextStatus);
				setFile(nextFile);
				setSelected((previous) => {
					const available = new Set(nextStatus.files.map((item) => item.path));
					return new Set([...previous].filter((value) => available.has(value)));
				});
			} catch (reason) {
				setError(reason instanceof Error ? reason.message : t(Key.asPError));
			} finally {
				if (!quiet) setBusy(null);
			}
		},
		[path],
	);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	useEffect(() => {
		const onFocus = () => void refresh(true);
		window.addEventListener("focus", onFocus);
		return () => window.removeEventListener("focus", onFocus);
	}, [refresh]);

	const allSelected = useMemo(
		() =>
			!!status?.files.length &&
			status.files.every((item) => selected.has(item.path)),
		[selected, status],
	);

	const toggleAll = () => {
		if (!status) return;
		setSelected(
			allSelected ? new Set() : new Set(status.files.map((item) => item.path)),
		);
	};

	const saveDraft = async () => {
		if (!path || content === undefined) return;
		setBusy("save");
		setNotice("");
		setError("");
		try {
			const result = await request<StudioPublishWriteResult>("write", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					path,
					content,
					expectedHash: file?.sha256 ?? undefined,
				}),
			});
			setStatus(result.status);
			setFile({
				path,
				exists: true,
				content,
				sha256: result.sha256,
			});
			setNotice(t(Key.asPSaved));
			onSaved?.(result);
		} catch (reason) {
			setError(reason instanceof Error ? reason.message : t(Key.asPError));
			await refresh(true);
		} finally {
			setBusy(null);
		}
	};

	const commit = async () => {
		if (!status || selected.size === 0) {
			setError(t(Key.asPSelectRequired));
			return;
		}
		setBusy("commit");
		setNotice("");
		setError("");
		try {
			const result = await request<StudioPublishCommitResult>("commit", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					message,
					paths: [...selected],
					expectedHead: status.head,
				}),
			});
			setStatus(result.status);
			setSelected(new Set());
			setMessage("");
			setNotice(t(Key.asPCommitSuccess, { sha: result.shortSha }));
			onCommitted?.(result);
			await refresh(true);
		} catch (reason) {
			setError(reason instanceof Error ? reason.message : t(Key.asPError));
			await refresh(true);
		} finally {
			setBusy(null);
		}
	};

	const push = async () => {
		if (!status) return;
		setBusy("push");
		setNotice("");
		setError("");
		try {
			const result = await request<StudioPublishPushResult>("push", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					expectedHead: status.head,
					setUpstream,
				}),
			});
			setStatus(result.status);
			setNotice(t(Key.asPPushSuccess, { branch: result.status.branch }));
			onPushed?.(result);
		} catch (reason) {
			setError(reason instanceof Error ? reason.message : t(Key.asPError));
			await refresh(true);
		} finally {
			setBusy(null);
		}
	};

	return (
		<section className="as-publish" aria-label={t(Key.asPTitle)}>
			<header className="as-publish__header">
				<span className="as-publish__mark">
					<Icon name="git" size={20} />
				</span>
				<div>
					<h2>{t(Key.asPTitle)}</h2>
					<p>{t(Key.asPSubtitle)}</p>
				</div>
				<IconButton
					label={t(Key.asPRefresh)}
					icon={<Icon name="history" size={17} />}
					disabled={busy !== null}
					onClick={() => void refresh()}
				/>
			</header>

			{busy === "status" && !status ? (
				<p className="as-publish__loading" role="status">
					{t(Key.asPLoading)}
				</p>
			) : status ? (
				<>
					<dl className="as-publish__status">
						<div>
							<dt>{t(Key.asPBranch)}</dt>
							<dd>{status.branch}</dd>
						</div>
						<div>
							<dt>{t(Key.asPHead)}</dt>
							<dd title={status.head}>{shortHead(status.head)}</dd>
						</div>
						<div>
							<dt>{t(Key.asPUpstream)}</dt>
							<dd>{status.upstream || "—"}</dd>
							<small>
								{t(Key.asPSync, {
									ahead: status.ahead,
									behind: status.behind,
								})}
							</small>
						</div>
					</dl>

					{status.detached && (
						<p className="as-publish__warning" role="status">
							<Icon name="info" size={16} />
							{t(Key.asPDetached)}
						</p>
					)}
					{!status.remote && (
						<p className="as-publish__warning" role="status">
							<Icon name="info" size={16} />
							{t(Key.asPNoRemote)}
						</p>
					)}

					{path && content !== undefined && (
						<section className="as-publish__draft">
							<div>
								<strong>{t(Key.asPSaveDraft)}</strong>
								<code>{path}</code>
								<p>{t(Key.asPSaveDraftHelp)}</p>
							</div>
							<Button
								variant="secondary"
								disabled={busy !== null}
								onClick={() => void saveDraft()}
							>
								{busy === "save"
									? `${t(Key.asPSaveDraft)}…`
									: t(Key.asPSaveDraft)}
							</Button>
						</section>
					)}

					<section className="as-publish__files">
						<div className="as-publish__files-heading">
							<div className="as-publish__select-all">
								<Checkbox
									checked={allSelected}
									onChange={toggleAll}
									label={t(Key.asPFiles, { count: status.files.length })}
								/>
								<span>{t(Key.asPFiles, { count: status.files.length })}</span>
							</div>
							{status.remote && (
								<code title={status.remote}>{status.remote}</code>
							)}
						</div>
						{status.files.length ? (
							<ul className="as-publish__file-list">
								{status.files.map((item) => (
									<li key={item.path}>
										<Checkbox
											checked={selected.has(item.path)}
											onChange={() =>
												setSelected((previous) => {
													const next = new Set(previous);
													if (next.has(item.path)) next.delete(item.path);
													else next.add(item.path);
													return next;
												})
											}
											label={item.path}
										/>
										<span className="as-publish__file-path">{item.path}</span>
										<span className="as-publish__badges">
											{fileBadges(item).map((badge) => (
												<small key={badge}>{badge}</small>
											))}
										</span>
									</li>
								))}
							</ul>
						) : (
							<p className="as-publish__empty">
								<Icon name="check" size={16} />
								{t(Key.asPClean)}
							</p>
						)}
					</section>

					<section className="as-publish__commit">
						<label htmlFor="as-publish-message">
							{t(Key.asPCommitMessage)}
						</label>
						<textarea
							id="as-publish-message"
							rows={3}
							value={message}
							placeholder={t(Key.asPCommitPlaceholder)}
							onChange={(event) => setMessage(event.target.value)}
							maxLength={5_000}
						/>
						<p>{t(Key.asPCommitHelp)}</p>
						<div className="as-publish__actions">
							<Button
								variant="primary"
								disabled={
									busy !== null ||
									status.detached ||
									!status.files.length ||
									!selected.size ||
									!message.trim()
								}
								onClick={() => void commit()}
							>
								{busy === "commit" ? `${t(Key.asPCommit)}…` : t(Key.asPCommit)}
							</Button>
						</div>
					</section>

					<section className="as-publish__push">
						<div>
							<strong>{t(Key.asPPush)}</strong>
							<p>{t(Key.asPPushHelp)}</p>
						</div>
						{!status.upstream && (
							<label className="as-publish__upstream">
								<input
									type="checkbox"
									checked={setUpstream}
									onChange={(event) => setSetUpstream(event.target.checked)}
								/>
								{t(Key.asPSetUpstream)}
							</label>
						)}
						<Button
							variant="secondary"
							disabled={
								busy !== null ||
								status.detached ||
								!status.remote ||
								(!status.upstream && !setUpstream)
							}
							onClick={() => void push()}
						>
							{busy === "push" ? `${t(Key.asPPush)}…` : t(Key.asPPush)}
						</Button>
					</section>
				</>
			) : null}

			<p className="as-publish__notice" aria-live="polite">
				{notice}
			</p>
			{error && (
				<p className="as-publish__error" role="alert">
					<Icon name="info" size={16} />
					{error}
				</p>
			)}
		</section>
	);
}

export default PublishPanel;
