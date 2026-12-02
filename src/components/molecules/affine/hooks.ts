import { type RefObject, useEffect, useRef } from "react";
export function useAutoFocus<T extends HTMLElement>(
	enabled?: boolean,
): RefObject<T | null> {
	const ref = useRef<T | null>(null);
	useEffect(() => {
		if (enabled) ref.current?.focus();
	}, [enabled]);
	return ref;
}
