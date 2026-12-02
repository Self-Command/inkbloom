import { Button, Icon, Input } from "@components/molecules/affine/ui";
import { type ReactElement, useEffect, useRef, useState } from "react";
import type {
	StudioInsertAsset,
	StudioMediaKind,
} from "@/integration/studio-media-assets";
import { configMediaAccept, configMediaLabel } from "./config-media-schema";
import {
	loadConfigMediaAssets,
	uploadConfigMedia,
} from "./config-media-upload";
import "./config-media-field.css";

export interface MediaQuickPickerProps {
	label: string;
	kind: StudioMediaKind;
	onSelect: (url: string) => void;
	onOpenLibrary?: () => void;
	uploadTestId?: string;
	libraryTestId?: string;
}

export function MediaQuickPicker({
	label,
	kind,
	onSelect,
	onOpenLibrary,
	uploadTestId = "as-media-upload-file",
	libraryTestId,
}: MediaQuickPickerProps): ReactElement {
	const input = useRef<HTMLInputElement>(null);
	const picker = useRef<HTMLDivElement>(null);
	const popover = useRef<HTMLDivElement>(null);
	const [uploading, setUploading] = useState(false);
	const [assets, setAssets] = useState<StudioInsertAsset[] | null>(null);
	const [libraryOpen, setLibraryOpen] = useState(false);
	const [status, setStatus] = useState("");
	const [error, setError] = useState("");
	const closeLibrary = () => {
		setLibraryOpen(false);
		picker.current
			?.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')
			?.focus();
	};

	useEffect(() => {
		if (!libraryOpen || onOpenLibrary) return;
		const frame = window.requestAnimationFrame(() => {
			const firstOption = popover.current?.querySelector<HTMLElement>(
				'[role="option"]',
			);
			(firstOption ?? popover.current)?.focus();
		});
		return () => window.cancelAnimationFrame(frame);
	}, [assets, libraryOpen, onOpenLibrary]);

	const upload = async (file: File | undefined) => {
		if (!file) return;
		setUploading(true);
		setError("");
		setStatus("");
		try {
			const asset = await uploadConfigMedia(file, kind);
			onSelect(asset.url);
			setAssets((current) =>
				current
					? [asset, ...current.filter((entry) => entry.url !== asset.url)]
					: [asset],
			);
			setStatus(`已上传 ${asset.name}`);
		} catch (uploadError) {
			setError(uploadError instanceof Error ? uploadError.message : "上传失败");
		} finally {
			setUploading(false);
			if (input.current) input.current.value = "";
		}
	};

	const openLibrary = async () => {
		if (onOpenLibrary) {
			onOpenLibrary();
			return;
		}
		setLibraryOpen((value) => !value);
		if (assets || uploading) return;
		setError("");
		setStatus("正在读取媒体库…");
		try {
			setAssets(await loadConfigMediaAssets(kind));
			setStatus("");
		} catch (libraryError) {
			setStatus("");
			setError(
				libraryError instanceof Error ? libraryError.message : "媒体库读取失败",
			);
		}
	};

	return (
		<div className="ahs-media-picker" ref={picker}>
			<input
				ref={input}
				type="file"
				accept={configMediaAccept(kind)}
				hidden
				data-testid={uploadTestId}
				onChange={(event) => void upload(event.target.files?.[0])}
			/>
			<div className="ahs-media-picker-actions">
				<Button
					variant="secondary"
					disabled={uploading}
					prefix={<Icon name="upload" size={15} />}
					aria-label={`上传${label}文件`}
					onClick={() => input.current?.click()}
				>
					{uploading ? "上传中…" : `上传${configMediaLabel(kind)}`}
				</Button>
				<Button
					variant="plain"
					prefix={<Icon name="folder" size={15} />}
					aria-expanded={onOpenLibrary ? undefined : libraryOpen}
					aria-haspopup={onOpenLibrary ? "dialog" : "listbox"}
					data-testid={libraryTestId}
					onClick={() => void openLibrary()}
				>
					媒体库
				</Button>
			</div>
			{!onOpenLibrary && libraryOpen && (
				<div
					ref={popover}
					className="ahs-media-library-popover"
					role="listbox"
					aria-label={`${configMediaLabel(kind)}媒体库`}
					tabIndex={-1}
					onKeyDown={(event) => {
						if (event.key === "Escape") {
							event.preventDefault();
							closeLibrary();
							return;
						}
						if (event.key !== "Tab") return;
						const options = Array.from(
							popover.current?.querySelectorAll<HTMLElement>(
								'[role="option"]',
							) ?? [],
						);
						if (!options.length) return;
						const first = options[0];
						const last = options.at(-1);
						if (event.shiftKey && document.activeElement === first) {
							event.preventDefault();
							last?.focus();
						} else if (!event.shiftKey && document.activeElement === last) {
							event.preventDefault();
							first?.focus();
						}
					}}
				>
					<strong>{configMediaLabel(kind)}媒体库</strong>
					{assets === null ? (
						<p>{status || "加载中…"}</p>
					) : assets.length === 0 ? (
						<p>媒体库中还没有{configMediaLabel(kind)}。</p>
					) : (
						<div className="ahs-media-library-grid">
							{assets.map((asset) => (
								<button
									key={asset.id}
									type="button"
									role="option"
									aria-label={`选择 ${asset.name}`}
									onClick={() => {
										onSelect(asset.url);
										closeLibrary();
									}}
								>
									{asset.kind === "image" ? (
										<img src={asset.url} alt="" loading="lazy" />
									) : (
										<Icon
											name={asset.kind === "video" ? "video" : "audio"}
											size={24}
										/>
									)}
									<span>{asset.name}</span>
								</button>
							))}
						</div>
					)}
				</div>
			)}
			{(status || error) && (
				<p
					className="ahs-media-status"
					data-error={Boolean(error)}
					role={error ? "alert" : "status"}
				>
					{error || status}
				</p>
			)}
		</div>
	);
}

export function MediaPreview({
	url: source,
	kind,
	label,
}: {
	url: string;
	kind: StudioMediaKind;
	label: string;
}): ReactElement | null {
	if (!source.trim()) return null;
	if (kind === "image")
		return <img className="ahs-media-preview" src={source} alt={label} />;
	if (kind === "video")
		return (
			// biome-ignore lint/a11y/useMediaCaption: Arbitrary uploaded media has no transcript; this is a configuration preview.
			<video
				className="ahs-media-preview"
				src={source}
				controls
				preload="metadata"
				aria-label={`${label}预览`}
			/>
		);
	return (
		// biome-ignore lint/a11y/useMediaCaption: Arbitrary uploaded audio has no transcript; this is a configuration preview.
		<audio
			className="ahs-media-audio-preview"
			src={source}
			controls
			preload="metadata"
			aria-label={`${label}预览`}
		/>
	);
}

export interface MediaUrlFieldProps {
	kind: StudioMediaKind;
	label: string;
	value: string;
	onChange: (value: string) => void;
	placeholder?: string;
	rootTestId?: string;
	inputTestId?: string;
	uploadTestId?: string;
	libraryTestId?: string;
	dataPath?: string;
	onOpenLibrary?: () => void;
	showPreview?: boolean;
	className?: string;
}

/**
 * Shared URL + upload + media-library control. Inkbloom-owned data and content
 * forms all use this adapter so media validation and upload stay single-source.
 */
export function MediaUrlField({
	kind,
	label,
	value,
	onChange,
	placeholder = "填写 URL 或本地路径，也可使用上传 / 媒体库",
	rootTestId,
	inputTestId,
	uploadTestId,
	libraryTestId,
	dataPath,
	onOpenLibrary,
	showPreview = true,
	className = "",
}: MediaUrlFieldProps): ReactElement {
	return (
		<div
			className={`ahs-media-field${className ? ` ${className}` : ""}`}
			data-media-path={dataPath}
			data-media-kind={kind}
			data-testid={rootTestId}
		>
			<div className="ahs-media-field-row">
				<Input
					type="url"
					label={label}
					value={value}
					placeholder={placeholder}
					data-testid={inputTestId}
					onChange={onChange}
				/>
				<MediaQuickPicker
					label={label}
					kind={kind}
					onSelect={onChange}
					onOpenLibrary={onOpenLibrary}
					uploadTestId={uploadTestId}
					libraryTestId={libraryTestId}
				/>
			</div>
			{showPreview && <MediaPreview url={value} kind={kind} label={label} />}
		</div>
	);
}
