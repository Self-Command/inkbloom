import type { ReactElement } from "react";
import {
	configMediaDescriptor,
	configMediaKind,
	configMediaLabel,
} from "./config-media-schema";
import { MediaQuickPicker, MediaUrlField } from "./MediaUrlField";
import type { SiteConfigDomainId } from "./site-config-model";
import "./config-media-field.css";

export function ConfigMediaField({
	domain,
	path,
	label,
	value,
	onChange,
}: {
	domain: SiteConfigDomainId;
	path: string;
	label: string;
	value: string;
	onChange: (value: string) => void;
}): ReactElement {
	const kind = configMediaKind(domain, path);
	return (
		<MediaUrlField
			kind={kind}
			label={label}
			value={value}
			onChange={onChange}
			dataPath={path}
		/>
	);
}

function parseLines(value: string): string[] {
	return value
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean);
}

export function ConfigMediaListField({
	domain,
	path,
	label,
	value,
	onChange,
}: {
	domain: SiteConfigDomainId;
	path: string;
	label: string;
	value: readonly string[];
	onChange: (value: string[]) => void;
}): ReactElement {
	const descriptor = configMediaDescriptor(domain, path);
	const kind = descriptor?.kind ?? configMediaKind(domain, path);
	return (
		<div className="ahs-media-field" data-media-path={path}>
			<textarea
				className="ahs-config-textarea"
				aria-label={label}
				value={value.join("\n")}
				rows={3}
				placeholder={`每行一个${configMediaLabel(kind)} URL，可直接上传追加`}
				onChange={(event) => onChange(parseLines(event.target.value))}
			/>
			<MediaQuickPicker
				label={label}
				kind={kind}
				onSelect={(url) =>
					onChange([...new Set([...value, url].filter(Boolean))])
				}
			/>
			{kind === "image" && value.length > 0 && (
				<div className="ahs-media-list-preview">
					{value.slice(0, 6).map((entry) => (
						<img key={entry} src={entry} alt="" loading="lazy" />
					))}
				</div>
			)}
		</div>
	);
}
