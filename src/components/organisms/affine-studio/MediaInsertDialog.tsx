import { Button, Icon, Input, Select } from "@components/molecules/affine/ui";
import { url } from "@utils/url-utils";
import {
	type ChangeEvent,
	type DragEvent,
	type ReactElement,
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import MediaTypeIcon from "./MediaTypeIcon";
import type { MediaInsertKind } from "./media-insert-types";
import "./media-insert-dialog.css";

type VideoProvider = "local" | "youtube" | "bilibili" | "acfun";

interface MediaAsset {
	id: string;
	url: string;
	kind: MediaInsertKind;
	mime: string;
	name: string;
	size: number;
	thumbnail?: string;
	alt?: string;
	title?: string;
}

interface MediaAssetPayload {
	assets?: Array<{
		id?: string;
		url?: string;
		kind?: string;
		mime?: string;
		name?: string;
		size?: number;
		thumbnail?: string;
		alt?: string;
		title?: string;
		album?: string;
	}>;
}

const kindLabels: Record<MediaInsertKind, string> = {
	image: "图片",
	video: "视频",
	audio: "音频",
};
const mediaKinds: MediaInsertKind[] = ["image", "video", "audio"];

const kindHints: Record<MediaInsertKind, string> = {
	image: "支持 JPEG、PNG、WebP、AVIF、GIF，最大 16 MB。",
	video: "支持 MP4、WebM，最大 100 MB。",
	audio: "支持 MP3、WAV、OGG、M4A，最大 32 MB。",
};

const accepts: Record<MediaInsertKind, string> = {
	image: "image/jpeg,image/png,image/webp,image/avif,image/gif",
	video: "video/mp4,video/webm",
	audio: "audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/x-m4a",
};

const maxBytes: Record<MediaInsertKind, number> = {
	image: 16 * 1024 * 1024,
	video: 100 * 1024 * 1024,
	audio: 32 * 1024 * 1024,
};

function formatBytes(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
	const units = ["B", "KB", "MB", "GB"];
	const index = Math.min(
		units.length - 1,
		Math.floor(Math.log(bytes) / Math.log(1024)),
	);
	const value = bytes / 1024 ** index;
	return `${value >= 10 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
}

function Field({
	label,
	children,
	error,
	errorId,
}: {
	label: string;
	children: ReactNode;
	error?: string;
	errorId?: string;
}): ReactElement {
	return (
		<div className={`as-media-insert-field ${error ? "is-invalid" : ""}`}>
			<span>{label}</span>
			{children}
			{error && (
				<span className="as-media-insert-field-error" id={errorId}>
					{error}
				</span>
			)}
		</div>
	);
}

function safeUrl(value: string): string | null {
	const source = value.trim();
	if (!source) return null;
	if (source.startsWith("/") && !source.startsWith("//")) return source;
	try {
		const parsed = new URL(source);
		return ["http:", "https:"].includes(parsed.protocol) ? parsed.href : null;
	} catch {
		return null;
	}
}

function safeAttribute(value: string): string {
	return value.replace(/["\r\n]/g, " ").trim();
}

function safeText(value: string): string {
	return value.replace(/[[\]\r\n]/g, " ").trim();
}

function readFile(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () =>
			typeof reader.result === "string"
				? resolve(reader.result)
				: reject(new Error("无法读取文件"));
		reader.onerror = () => reject(new Error("无法读取文件"));
		reader.readAsDataURL(file);
	});
}

export default function MediaInsertDialog({
	open,
	initialKind,
	initialFile,
	onClose,
	onFileConsumed,
	onInsert,
}: {
	open: boolean;
	initialKind: MediaInsertKind;
	initialFile?: File | null;
	onClose: () => void;
	onFileConsumed?: () => void;
	onInsert: (markdown: string, kind: MediaInsertKind) => void;
}): ReactElement | null {
	const fileInput = useRef<HTMLInputElement>(null);
	const card = useRef<HTMLElement>(null);
	const [kind, setKind] = useState<MediaInsertKind>(initialKind);
	const [provider, setProvider] = useState<VideoProvider>("local");
	const [assets, setAssets] = useState<MediaAsset[]>([]);
	const [assetsLoading, setAssetsLoading] = useState(false);
	const [assetsError, setAssetsError] = useState("");
	const [assetsRetry, setAssetsRetry] = useState(0);
	const [source, setSource] = useState("");
	const [preview, setPreview] = useState("");
	const [fileName, setFileName] = useState("");
	const [title, setTitle] = useState("");
	const [alt, setAlt] = useState("");
	const [width, setWidth] = useState("100");
	const [preload, setPreload] = useState("none");
	const [page, setPage] = useState("1");
	const [uploading, setUploading] = useState(false);
	const [dragging, setDragging] = useState(false);
	const [error, setError] = useState("");
	const [errorField, setErrorField] = useState<"source" | "title" | null>(null);
	const [notice, setNotice] = useState("");

	const resetFields = useCallback((nextKind: MediaInsertKind) => {
		setKind(nextKind);
		setProvider("local");
		setSource("");
		setPreview("");
		setFileName("");
		setTitle("");
		setAlt("");
		setWidth("100");
		setPreload("none");
		setPage("1");
		setError("");
		setErrorField(null);
		setNotice("");
		setDragging(false);
	}, []);

	useEffect(() => {
		if (!open) return;
		resetFields(initialKind);
	}, [initialKind, open, resetFields]);

	useEffect(() => {
		if (!open) return;
		const focusCard = window.requestAnimationFrame(() => card.current?.focus());
		const handleKeys = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				event.stopPropagation();
				onClose();
				return;
			}
			if (event.key !== "Tab") return;
			const focusable = card.current?.querySelectorAll<HTMLElement>(
				'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
			);
			if (!focusable?.length) return;
			const first = focusable[0];
			const last = focusable[focusable.length - 1];
			if (event.shiftKey && document.activeElement === first) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault();
				first.focus();
			}
		};
		window.addEventListener("keydown", handleKeys, true);
		return () => {
			window.cancelAnimationFrame(focusCard);
			window.removeEventListener("keydown", handleKeys, true);
		};
	}, [onClose, open]);

	useEffect(() => {
		if (!open) return;
		void assetsRetry;
		const controller = new AbortController();
		setAssetsLoading(true);
		setAssetsError("");
		setAssets([]);
		const requests = [
			fetch(url(`/__studio/media/assets?kind=${kind}`), {
				signal: controller.signal,
			}),
			...(kind === "image"
				? [fetch(url("/__studio/media/"), { signal: controller.signal })]
				: []),
		];
		void Promise.allSettled(requests)
			.then(async (responses) => {
				const next = new Map<string, MediaAsset>();
				let reachable = false;
				for (const response of responses) {
					if (response.status !== "fulfilled" || !response.value.ok) continue;
					reachable = true;
					const payload = (await response.value
						.json()
						.catch(() => null)) as MediaAssetPayload | null;
					for (const asset of payload?.assets ?? []) {
						if (!asset.url || !asset.name) continue;
						const assetKind =
							asset.kind === "video" || asset.kind === "audio"
								? asset.kind
								: "image";
						if (assetKind !== kind) continue;
						next.set(asset.url, {
							id: asset.id ?? asset.url,
							url: asset.url,
							kind: assetKind,
							mime: asset.mime ?? "",
							name: asset.name,
							size: Number(asset.size ?? 0),
							thumbnail: asset.thumbnail,
							alt: asset.alt,
							title: asset.title,
						});
					}
				}
				if (!controller.signal.aborted) {
					setAssets([...next.values()].slice(0, 24));
					if (!reachable)
						setAssetsError("媒体库读取失败，可直接上传或填写媒体地址。");
				}
			})
			.finally(() => {
				if (!controller.signal.aborted) setAssetsLoading(false);
			});
		return () => controller.abort();
	}, [assetsRetry, kind, open]);

	const selectedAsset = useMemo(
		() => assets.find((asset) => asset.url === source),
		[assets, source],
	);

	const chooseFile = useCallback(
		async (file: File | undefined) => {
			if (!file) return;
			setError("");
			setErrorField(null);
			setNotice("");
			if (!file.type.startsWith(`${kind}/`)) {
				setError(`请选择${kindLabels[kind]}文件。`);
				return;
			}
			if (file.size > maxBytes[kind]) {
				setError(
					`${kindLabels[kind]}不能超过 ${formatBytes(maxBytes[kind])}。`,
				);
				return;
			}
			setUploading(true);
			setFileName(file.name);
			if (kind !== "image")
				setTitle((current) => current || file.name.replace(/\.[^.]+$/, ""));
			try {
				const dataUrl = await readFile(file);
				if (kind !== "audio") setPreview(dataUrl);
				const response = await fetch(url("/__studio/media/assets/upload"), {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ kind, fileName: file.name, dataUrl }),
				});
				const payload = (await response.json().catch(() => ({}))) as {
					asset?: MediaAsset;
					error?: string;
				};
				if (!response.ok || !payload.asset?.url)
					throw new Error(payload.error || String(response.status));
				const uploaded = payload.asset;
				setSource(uploaded.url);
				setAssets((current) => [
					uploaded,
					...current.filter((asset) => asset.url !== uploaded.url),
				]);
				setPreview(uploaded.url);
				setNotice("上传完成，参数确认后即可插入。");
			} catch (uploadError) {
				setPreview("");
				setError(
					uploadError instanceof Error ? uploadError.message : "上传失败",
				);
			} finally {
				setUploading(false);
			}
		},
		[kind],
	);

	useEffect(() => {
		if (!open || !initialFile) return;
		const timer = window.setTimeout(() => {
			void chooseFile(initialFile);
			onFileConsumed?.();
		}, 0);
		return () => window.clearTimeout(timer);
	}, [chooseFile, initialFile, onFileConsumed, open]);

	const onFileInput = (event: ChangeEvent<HTMLInputElement>) => {
		void chooseFile(event.target.files?.[0]);
		event.target.value = "";
	};
	const onDrop = (event: DragEvent<HTMLElement>) => {
		event.preventDefault();
		setDragging(false);
		void chooseFile(event.dataTransfer.files?.[0]);
	};

	const buildMarkdown = (): {
		markdown: string;
		problem?: string;
		field?: "source" | "title";
	} => {
		const cleanTitle = safeAttribute(title);
		const rawSource = source.trim();
		const cleanSource = safeUrl(source);
		if (kind !== "video" || provider === "local") {
			if (!cleanSource)
				return {
					markdown: "",
					problem: "请先上传或填写媒体地址。",
					field: "source",
				};
		}
		if (kind === "image") {
			const cleanAlt = safeAttribute(alt || cleanTitle || fileName);
			const widthToken =
				width !== "100"
					? ` w-${Math.min(100, Math.max(1, Number(width)))}%`
					: "";
			const quotedTitle = cleanTitle ? ` "${cleanTitle}"` : "";
			return {
				markdown: `![${cleanAlt}${widthToken}](${cleanSource}${quotedTitle})`,
			};
		}
		if (kind === "audio") {
			if (!cleanTitle)
				return {
					markdown: "",
					problem: "请填写音频标题。",
					field: "title",
				};
			return {
				markdown: `:audio-reader[${safeText(cleanTitle)}]{src="${cleanSource}"}`,
			};
		}
		if (kind === "video" && provider !== "local" && !cleanTitle)
			return {
				markdown: "",
				problem: "请填写视频标题。",
				field: "title",
			};
		if (provider === "youtube") {
			if (!/^[\w-]{11}$/.test(rawSource))
				return {
					markdown: "",
					problem: "YouTube 视频 ID 应为 11 位。",
					field: "source",
				};
			return {
				markdown: `::youtube{id="${rawSource}" title="${cleanTitle}" preload="${preload}"}`,
			};
		}
		if (provider === "bilibili") {
			if (!/^BV[0-9A-Za-z]+$/.test(rawSource))
				return {
					markdown: "",
					problem: "请输入有效的 Bilibili BV 号。",
					field: "source",
				};
			const part = Math.max(1, Number.parseInt(page, 10) || 1);
			return {
				markdown: `::bilibili{bvid="${rawSource}" title="${cleanTitle}" p=${part} preload="${preload}"}`,
			};
		}
		if (provider === "acfun") {
			if (!/^ac\d+$/i.test(rawSource))
				return {
					markdown: "",
					problem: "请输入有效的 AcFun acid。",
					field: "source",
				};
			return {
				markdown: `::acfun{acid="${rawSource}" title="${cleanTitle}" preload="${preload}"}`,
			};
		}
		if (!cleanTitle)
			return {
				markdown: "",
				problem: "请填写视频标题。",
				field: "title",
			};
		return {
			markdown: `::artplayer{src="${cleanSource}" title="${cleanTitle}" preload="${preload}"}`,
		};
	};

	const confirm = () => {
		const result = buildMarkdown();
		if (result.problem) {
			setError(result.problem);
			setErrorField(result.field ?? null);
			return;
		}
		setErrorField(null);
		onInsert(result.markdown, kind);
	};

	if (!open) return null;

	const externalVideo = kind === "video" && provider !== "local";
	const sourceLabel = externalVideo
		? provider === "youtube"
			? "YouTube 视频 ID"
			: provider === "bilibili"
				? "Bilibili BV 号"
				: "AcFun acid"
		: kind === "image"
			? "图片地址"
			: kind === "video"
				? "视频地址"
				: "音频地址";
	const sourceError = errorField === "source" ? error : "";
	const titleError = errorField === "title" ? error : "";
	const switchKind = (next: MediaInsertKind, focus = false) => {
		resetFields(next);
		if (focus)
			window.requestAnimationFrame(() =>
				document.getElementById(`as-media-tab-${next}`)?.focus(),
			);
	};

	return (
		<div
			className="as-media-insert-layer"
			onPointerDown={(event) => {
				if (event.target === event.currentTarget) onClose();
			}}
		>
			<section
				ref={card}
				className="as-media-insert-card"
				role="dialog"
				aria-modal="true"
				aria-label="插入媒体"
				data-testid="as-media-insert"
				tabIndex={-1}
			>
				<header className="as-media-insert-header">
					<div>
						<strong>插入媒体</strong>
						<p>上传或选择媒体，设置参数后写入 Inkbloom Markdown。</p>
					</div>
					<button
						type="button"
						className="as-media-insert-close"
						aria-label="关闭"
						onClick={onClose}
					>
						<Icon name="close" size={17} />
					</button>
				</header>
				<div
					className="as-media-insert-kinds"
					role="tablist"
					aria-label="媒体类型"
				>
					{mediaKinds.map((item) => (
						<button
							type="button"
							role="tab"
							key={item}
							id={`as-media-tab-${item}`}
							aria-controls="as-media-panel"
							aria-selected={kind === item}
							tabIndex={kind === item ? 0 : -1}
							className={kind === item ? "is-active" : ""}
							data-testid={`as-media-kind-${item}`}
							onClick={() => switchKind(item)}
							onKeyDown={(event) => {
								if (
									!["ArrowLeft", "ArrowRight", "Home", "End"].includes(
										event.key,
									)
								)
									return;
								event.preventDefault();
								const current = mediaKinds.indexOf(item);
								const next =
									event.key === "Home"
										? 0
										: event.key === "End"
											? mediaKinds.length - 1
											: event.key === "ArrowLeft"
												? (current - 1 + mediaKinds.length) % mediaKinds.length
												: (current + 1) % mediaKinds.length;
								switchKind(mediaKinds[next], true);
							}}
						>
							<MediaTypeIcon kind={item} />
							{kindLabels[item]}
						</button>
					))}
				</div>
				<div
					className="as-media-insert-scroll"
					id="as-media-panel"
					role="tabpanel"
					aria-labelledby={`as-media-tab-${kind}`}
				>
					{kind === "video" && (
						<Field label="视频来源">
							<Select
								label="视频来源"
								value={provider}
								onChange={(value) => {
									setProvider(value as VideoProvider);
									setSource("");
									setPreview("");
									setError("");
									setErrorField(null);
								}}
								options={[
									{ value: "local", label: "本地上传 / 视频地址" },
									{ value: "youtube", label: "YouTube" },
									{ value: "bilibili", label: "Bilibili" },
									{ value: "acfun", label: "AcFun" },
								]}
							/>
						</Field>
					)}
					{!externalVideo && (
						<fieldset
							className={`as-media-dropzone ${dragging ? "is-dragging" : ""}`}
							onDragEnter={(event) => {
								event.preventDefault();
								setDragging(true);
							}}
							onDragOver={(event) => event.preventDefault()}
							onDragLeave={() => setDragging(false)}
							onDrop={onDrop}
						>
							<legend className="as-media-insert-visually-hidden">
								上传{kindLabels[kind]}
							</legend>
							<span>
								<MediaTypeIcon kind={kind} size={28} />
							</span>
							<strong>
								{uploading ? "正在上传…" : `拖入${kindLabels[kind]}或选择文件`}
							</strong>
							<p>{kindHints[kind]}</p>
							<Button
								variant="secondary"
								disabled={uploading}
								onClick={() => fileInput.current?.click()}
								data-testid="as-media-upload"
							>
								选择{kindLabels[kind]}
							</Button>
							<input
								ref={fileInput}
								type="file"
								accept={accepts[kind]}
								hidden
								onChange={onFileInput}
							/>
						</fieldset>
					)}
					<div className="as-media-insert-fields">
						<Field
							label={sourceLabel}
							error={sourceError}
							errorId="as-media-source-error"
						>
							<Input
								label={sourceLabel}
								value={source}
								data-testid="as-media-source"
								aria-invalid={sourceError ? true : undefined}
								aria-describedby={
									sourceError ? "as-media-source-error" : undefined
								}
								onChange={(value) => {
									setSource(value);
									setPreview(kind === "image" ? value : "");
									setError("");
									setErrorField(null);
								}}
							/>
						</Field>
						{kind === "image" && (
							<>
								<Field label="图片描述">
									<Input
										label="图片描述"
										value={alt}
										data-testid="as-media-alt"
										onChange={setAlt}
									/>
								</Field>
								<Field label="图片说明 / 图注">
									<Input
										label="图片说明 / 图注"
										value={title}
										data-testid="as-media-title"
										onChange={setTitle}
									/>
								</Field>
								<Field label="显示宽度">
									<Select
										label="显示宽度"
										value={width}
										onChange={setWidth}
										options={[25, 50, 75, 100].map((value) => ({
											value: String(value),
											label: `${value}%`,
										}))}
									/>
								</Field>
							</>
						)}
						{kind === "video" && (
							<>
								<Field
									label="视频标题"
									error={titleError}
									errorId="as-media-title-error"
								>
									<Input
										label="视频标题"
										value={title}
										data-testid="as-media-title"
										aria-invalid={titleError ? true : undefined}
										aria-describedby={
											titleError ? "as-media-title-error" : undefined
										}
										onChange={(value) => {
											setTitle(value);
											setError("");
											setErrorField(null);
										}}
									/>
								</Field>
								<Field label="预加载">
									<Select
										label="预加载"
										value={preload}
										onChange={setPreload}
										options={[
											{ value: "none", label: "不预加载" },
											{ value: "auto", label: "自动" },
										]}
									/>
								</Field>
								{provider === "bilibili" && (
									<Field label="分 P">
										<Input label="分 P" value={page} onChange={setPage} />
									</Field>
								)}
							</>
						)}
						{kind === "audio" && (
							<Field
								label="音频标题"
								error={titleError}
								errorId="as-media-title-error"
							>
								<Input
									label="音频标题"
									value={title}
									data-testid="as-media-title"
									aria-invalid={titleError ? true : undefined}
									aria-describedby={
										titleError ? "as-media-title-error" : undefined
									}
									onChange={(value) => {
										setTitle(value);
										setError("");
										setErrorField(null);
									}}
								/>
							</Field>
						)}
					</div>
					{(preview || selectedAsset?.thumbnail) && kind === "image" && (
						<figure className="as-media-insert-preview">
							<img
								src={url(preview || selectedAsset?.thumbnail || source)}
								alt=""
							/>
							<figcaption>
								{fileName || selectedAsset?.name || "图片预览"}
							</figcaption>
						</figure>
					)}
					{preview && kind === "video" && provider === "local" && (
						<video
							className="as-media-insert-player"
							src={url(preview)}
							controls
							preload="metadata"
						>
							<track
								kind="captions"
								label="媒体自带字幕"
								src="data:text/vtt;charset=utf-8,WEBVTT%0A%0A"
							/>
						</video>
					)}
					{source && kind === "audio" && (
						<audio
							className="as-media-insert-player"
							src={url(source)}
							controls
							preload="metadata"
						>
							<track
								kind="captions"
								label="音频说明"
								src="data:text/vtt;charset=utf-8,WEBVTT%0A%0A"
							/>
						</audio>
					)}
					{assets.length > 0 && (
						<section className="as-media-insert-library">
							<header>
								<strong>媒体库</strong>
								<span>{assetsLoading ? "读取中…" : `${assets.length} 项`}</span>
							</header>
							<div className="as-media-insert-grid">
								{assets.map((asset) => (
									<button
										type="button"
										key={asset.url}
										className={asset.url === source ? "is-selected" : undefined}
										title={asset.name}
										onClick={() => {
											setSource(asset.url);
											setTitle(
												asset.title || asset.name.replace(/\.[^.]+$/, ""),
											);
											setAlt(asset.alt || "");
											setPreview(asset.thumbnail || asset.url);
											setNotice("");
											setError("");
											setErrorField(null);
										}}
									>
										{asset.kind === "image" ? (
											<img
												src={url(asset.thumbnail || asset.url)}
												alt=""
												loading="lazy"
											/>
										) : (
											<MediaTypeIcon kind={asset.kind} size={22} />
										)}
										<span>{asset.name}</span>
									</button>
								))}
							</div>
						</section>
					)}
					{assetsError && (
						<p className="as-media-insert-library-error" role="status">
							<Icon name="info" size={15} />
							<span>{assetsError}</span>
							<button
								type="button"
								onClick={() => setAssetsRetry((value) => value + 1)}
							>
								重试
							</button>
						</p>
					)}
					{notice && (
						<p className="as-media-insert-notice" role="status">
							{notice}
						</p>
					)}
					{error && !errorField && (
						<p className="as-media-insert-error" role="alert">
							<Icon name="info" size={15} />
							{error}
						</p>
					)}
				</div>
				<footer className="as-media-insert-actions">
					<Button variant="plain" onClick={onClose}>
						取消
					</Button>
					<Button
						variant="primary"
						disabled={uploading}
						data-testid="as-media-insert-confirm"
						onClick={confirm}
					>
						插入{kindLabels[kind]}
					</Button>
				</footer>
			</section>
		</div>
	);
}
