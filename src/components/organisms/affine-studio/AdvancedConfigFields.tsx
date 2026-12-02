import { Input, Toggle } from "@components/molecules/affine/ui";
import { type ReactElement, useEffect, useState } from "react";
import type { SiteConfigDomainId } from "./site-config-model";

function humanizePath(path: string): string {
	return path
		.replace(/\[(\d+)\]/g, " · $1")
		.replace(/[._-]+/g, " ")
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.replace(/\b\w/g, (value) => value.toUpperCase());
}

function updatePath(
	source: Record<string, unknown>,
	path: string,
	value: unknown,
): Record<string, unknown> {
	const [key, ...rest] = path.split(".");
	if (!key) return source;
	if (!rest.length) return { ...source, [key]: value };
	const current =
		source[key] &&
		typeof source[key] === "object" &&
		!Array.isArray(source[key])
			? (source[key] as Record<string, unknown>)
			: {};
	return { ...source, [key]: updatePath(current, rest.join("."), value) };
}

function JsonValueEditor({
	label,
	value,
	onChange,
}: {
	label: string;
	value: unknown;
	onChange: (value: unknown) => void;
}): ReactElement {
	const [text, setText] = useState(() => JSON.stringify(value, null, 2));
	const [error, setError] = useState("");
	useEffect(() => {
		setText(JSON.stringify(value, null, 2));
		setError("");
	}, [value]);
	return (
		<div className="ahs-unknown-json">
			<textarea
				className="ahs-config-textarea"
				aria-label={label}
				value={text}
				rows={Math.min(12, Math.max(4, text.split("\n").length))}
				spellCheck={false}
				onChange={(event) => {
					const next = event.target.value;
					setText(next);
					try {
						onChange(JSON.parse(next));
						setError("");
					} catch {
						setError("JSON 尚未闭合或类型无效；保存前必须修正。");
					}
				}}
			/>
			{error && (
				<p role="alert" className="ahs-media-status" data-error="true">
					{error}
				</p>
			)}
		</div>
	);
}

function UnknownNode({
	path,
	value,
	onChange,
}: {
	path: string;
	value: unknown;
	onChange: (value: unknown) => void;
}): ReactElement {
	const label = humanizePath(path);
	if (value && typeof value === "object" && !Array.isArray(value)) {
		const entries = Object.entries(value as Record<string, unknown>);
		if (entries.length)
			return (
				<div className="ahs-unknown-group">
					<strong>{label}</strong>
					{entries.map(([key, entry]) => (
						<UnknownNode
							key={`${path}.${key}`}
							path={`${path}.${key}`}
							value={entry}
							onChange={(next) =>
								onChange({
									...(value as Record<string, unknown>),
									[key]: next,
								})
							}
						/>
					))}
				</div>
			);
	}
	return (
		<div className="ahs-setting-row">
			<div className="ahs-setting-label">
				<h3>{label}</h3>
				<p>
					{Array.isArray(value)
						? "JSON 数组"
						: typeof value === "object"
							? "JSON 对象"
							: typeof value}
				</p>
			</div>
			<div className="ahs-setting-control">
				{typeof value === "boolean" ? (
					<Toggle label={label} checked={value} onChange={onChange} />
				) : typeof value === "number" ? (
					<Input
						label={label}
						type="number"
						value={String(value)}
						onChange={(next) =>
							onChange(next.trim() === "" ? null : Number(next))
						}
					/>
				) : typeof value === "string" ? (
					<Input label={label} value={value} onChange={onChange} />
				) : (
					<JsonValueEditor label={label} value={value} onChange={onChange} />
				)}
			</div>
		</div>
	);
}

/**
 * Generic editor for override fields this Studio build does not know yet.
 * Primitive values are structured controls; arrays/objects use JSON. The
 * surrounding page always patches these keys through the YAML document API, so
 * comments and unrelated fields are preserved.
 */
export function AdvancedConfigFields({
	domain,
	value,
	onChange,
}: {
	domain: SiteConfigDomainId;
	value: Record<string, unknown>;
	onChange: (value: Record<string, unknown>) => void;
}): ReactElement | null {
	const entries = Object.entries(value);
	if (!entries.length) return null;
	return (
		<section
			className="ahs-setting-group ahs-unknown-config"
			data-unknown-config={domain}
		>
			<header className="ahs-config-group-heading">
				<h2>上游新增字段</h2>
				<p>
					这些字段不在当前 Studio 的固定表单中。字段会原样保留，可在此安全修改；
					对象与数组使用严格 JSON，日期等特殊 YAML 值请继续在源码中编辑。
				</p>
			</header>
			{entries.map(([key, entry]) => (
				<UnknownNode
					key={key}
					path={key}
					value={entry}
					onChange={(next) => onChange(updatePath(value, key, next))}
				/>
			))}
		</section>
	);
}
