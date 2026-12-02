/** AFFiNE UI adapters. Original button and icon-button implementations and
 * Vanilla Extract styles are retained alongside this file under MIT. */

import {
	AiOutlineIcon,
	AllDocsIcon,
	ArrowDownSmallIcon,
	ArrowRightSmallIcon,
	BoldIcon,
	BookPanelIcon,
	CheckBoxCheckLinearIcon,
	CheckBoxUnIcon,
	CloseIcon,
	CodeIcon,
	CopyIcon,
	DeleteIcon,
	DownloadIcon,
	EditIcon,
	ExportIcon,
	FavoriteIcon,
	FilterIcon,
	FolderIcon,
	GithubIcon,
	HistoryIcon,
	ImageIcon,
	InfoIcon,
	ItalicIcon,
	MoonPanelIcon,
	MoreHorizontalIcon,
	PlusIcon,
	QuoteIcon,
	SearchIcon,
	SettingsIcon,
	SidebarIcon,
	SortIcon,
	SunPanelIcon,
	TextIcon,
	UploadIcon,
	ViewBarIcon,
	ViewLayersIcon,
} from "@blocksuite/icons/rc";
import clsx from "clsx";
import {
	type ForwardRefExoticComponent,
	forwardRef,
	type InputHTMLAttributes,
	type ReactElement,
	type ReactNode,
	type RefAttributes,
	useId,
} from "react";
import {
	Button as AffineButton,
	type ButtonProps as AffineButtonProps,
} from "./button";
import * as buttonStyle from "./button.css";
import { IconButton as AffineIconButton } from "./icon-button";
import * as inputStyle from "./input.css";
import * as menu from "./menu.css";

const icons = {
	search: SearchIcon,
	doc: AllDocsIcon,
	file: AllDocsIcon,
	folder: FolderIcon,
	folderOpen: FolderIcon,
	image: ImageIcon,
	code: CodeIcon,
	settings: SettingsIcon,
	history: HistoryIcon,
	chevronDown: ArrowDownSmallIcon,
	chevronRight: ArrowRightSmallIcon,
	arrowLeft: ArrowRightSmallIcon,
	arrowRight: ArrowRightSmallIcon,
	plus: PlusIcon,
	more: MoreHorizontalIcon,
	close: CloseIcon,
	check: CheckBoxCheckLinearIcon,
	grid: ViewLayersIcon,
	list: ViewBarIcon,
	filter: FilterIcon,
	sort: SortIcon,
	download: DownloadIcon,
	copy: CopyIcon,
	external: ExportIcon,
	sun: SunPanelIcon,
	moon: MoonPanelIcon,
	monitor: ViewBarIcon,
	edit: EditIcon,
	star: FavoriteIcon,
	book: BookPanelIcon,
	ai: AiOutlineIcon,
	git: GithubIcon,
	upload: UploadIcon,
	trash: DeleteIcon,
	panel: SidebarIcon,
	info: InfoIcon,
	text: TextIcon,
	bold: BoldIcon,
	italic: ItalicIcon,
	quote: QuoteIcon,
};
export function Icon({
	name,
	size = 20,
	className = "",
}: {
	name: string;
	size?: number;
	className?: string;
}): ReactElement {
	const Component = icons[name as keyof typeof icons] ?? AllDocsIcon;
	return (
		<Component
			width={size}
			height={size}
			className={className}
			aria-hidden="true"
			style={{
				flexShrink: 0,
				...(name === "arrowLeft" ? { transform: "rotate(180deg)" } : {}),
			}}
		/>
	);
}
export type ButtonProps = AffineButtonProps & {
	href?: string;
	type?: "button" | "submit" | "reset";
};
export function Button({
	href,
	type = "button",
	...props
}: ButtonProps): ReactElement {
	if (!href) return <AffineButton type={type} {...props} />;
	return (
		<a
			href={href}
			className={clsx(buttonStyle.button, props.className)}
			data-size={props.size ?? "default"}
			data-variant={props.variant ?? "secondary"}
			aria-label={props["aria-label"]}
			title={typeof props.tooltip === "string" ? props.tooltip : undefined}
		>
			{props.prefix && <span className={buttonStyle.icon}>{props.prefix}</span>}
			<span className={buttonStyle.content}>{props.children}</span>
			{props.suffix && <span className={buttonStyle.icon}>{props.suffix}</span>}
		</a>
	);
}
export function IconButton({
	label,
	icon,
	children,
	...props
}: Omit<AffineButtonProps, "prefix" | "variant" | "size"> & {
	label: string;
	icon?: ReactNode;
	children?: ReactNode;
	variant?: "plain" | "solid" | "danger";
}): ReactElement {
	return (
		<AffineIconButton
			aria-label={label}
			title={label}
			{...props}
			icon={
				(icon ?? children) as React.ReactElement<
					React.SVGAttributes<SVGElement>
				>
			}
		/>
	);
}
/** Adapted from AFFiNE Input/RowInput: border, prefix slots and composition-safe native value events. */
type InputProps = Omit<
	InputHTMLAttributes<HTMLInputElement>,
	"onChange" | "size" | "prefix"
> & {
	onChange?: (value: string) => void;
	label?: string;
	prefix?: ReactNode;
	size?: "default" | "large" | "extraLarge";
};

export const Input: ForwardRefExoticComponent<
	InputProps & RefAttributes<HTMLInputElement>
> = forwardRef<HTMLInputElement, InputProps>(function Input(
	{ onChange, label, prefix, className = "", size = "large", ...props },
	ref,
) {
	const id = useId();
	return (
		<label
			className={clsx(
				inputStyle.inputWrapper,
				"default",
				size === "large" && "large",
				className,
			)}
			htmlFor={props.id ?? id}
		>
			{prefix}
			<input
				{...props}
				id={props.id ?? id}
				ref={ref}
				aria-label={label ?? props["aria-label"] ?? props.placeholder}
				className={inputStyle.input}
				onChange={(e) => onChange?.(e.target.value)}
			/>
		</label>
	);
});
export function Select({
	label,
	value,
	onChange,
	options,
	disabled = false,
}: {
	label: string;
	value: string;
	onChange: (v: string) => void;
	options: { value: string; label: string }[];
	disabled?: boolean;
}): ReactElement {
	return (
		<label className="as-select">
			<select
				aria-label={label}
				value={value}
				onChange={(e) => onChange(e.target.value)}
				disabled={disabled}
			>
				{options.map((o) => (
					<option key={o.value} value={o.value}>
						{o.label}
					</option>
				))}
			</select>
			<Icon name="chevronDown" size={16} />
		</label>
	);
}
export function MenuItem({
	href,
	icon,
	active,
	children,
	postfix,
	onClick,
}: {
	href?: string;
	icon?: ReactNode;
	active?: boolean;
	children: ReactNode;
	postfix?: ReactNode;
	onClick?: () => void;
}): ReactElement {
	const body = (
		<>
			<span className={menu.iconsContainer}>{icon}</span>
			<span className={menu.content}>{children}</span>
			{postfix && (
				<span className={menu.postfix} data-postfix-display="always">
					{postfix}
				</span>
			)}
		</>
	);
	return href ? (
		<a
			className={menu.root}
			href={href}
			data-active={active}
			aria-current={active ? "page" : undefined}
		>
			{body}
		</a>
	) : (
		<button
			type="button"
			className={menu.root}
			data-active={active}
			onClick={onClick}
		>
			{body}
		</button>
	);
}
export function Checkbox({
	checked,
	onChange,
	label,
}: {
	checked: boolean;
	onChange: (v: boolean) => void;
	label: string;
}): ReactElement {
	return (
		<label className="as-checkbox">
			<input
				type="checkbox"
				checked={checked}
				aria-label={label}
				onChange={(e) => onChange(e.target.checked)}
			/>
			{checked ? <CheckBoxCheckLinearIcon /> : <CheckBoxUnIcon />}
		</label>
	);
}
export function Toggle({
	checked,
	onChange,
	label,
}: {
	checked: boolean;
	onChange: (v: boolean) => void;
	label: string;
}): ReactElement {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={checked}
			aria-label={label}
			className="as-toggle"
			onClick={() => onChange(!checked)}
		>
			<span />
		</button>
	);
}
