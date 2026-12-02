import type { CSSProperties, ReactElement, ReactNode } from "react";
export interface TooltipProps {
	content?: ReactNode;
	shortcut?: string[];
	children?: ReactNode;
}
export function Tooltip({ children, content }: TooltipProps): ReactElement {
	return (
		<span
			className="as-tooltip"
			title={typeof content === "string" ? content : undefined}
		>
			{children}
		</span>
	);
}
export function Loading({
	size,
	strokeColor,
}: {
	size?: string;
	strokeColor?: string;
}): ReactElement {
	return (
		<span
			className="as-spinner"
			style={{ width: size, height: size, color: strokeColor } as CSSProperties}
			aria-hidden="true"
		/>
	);
}
