export interface AiDiffLine {
	id: string;
	kind: "same" | "add" | "remove";
	text: string;
}

export interface AiDiffHunk {
	id: number;
	start: number;
	before: string[];
	after: string[];
	lines: AiDiffLine[];
}

export function buildAiLineDiff(before: string, after: string): AiDiffLine[] {
	const left = before.replace(/\r\n/g, "\n").split("\n");
	const right = after.replace(/\r\n/g, "\n").split("\n");
	if (left.length * right.length > 250_000) {
		let largeId = 0;
		return [
			...left.map((text) => ({
				id: `remove-${largeId++}`,
				kind: "remove" as const,
				text,
			})),
			...right.map((text) => ({
				id: `add-${largeId++}`,
				kind: "add" as const,
				text,
			})),
		];
	}
	const rows = left.length + 1;
	const columns = right.length + 1;
	const table = Array.from({ length: rows }, () => new Uint16Array(columns));
	for (let row = left.length - 1; row >= 0; row--) {
		for (let column = right.length - 1; column >= 0; column--) {
			table[row][column] =
				left[row] === right[column]
					? table[row + 1][column + 1] + 1
					: Math.max(table[row + 1][column], table[row][column + 1]);
		}
	}
	const result: AiDiffLine[] = [];
	let id = 0;
	const push = (kind: AiDiffLine["kind"], text: string) => {
		result.push({ id: `${kind}-${id++}`, kind, text });
	};
	let row = 0;
	let column = 0;
	while (row < left.length || column < right.length) {
		if (
			row < left.length &&
			column < right.length &&
			left[row] === right[column]
		) {
			push("same", left[row]);
			row += 1;
			column += 1;
		} else if (
			column < right.length &&
			(row >= left.length || table[row][column + 1] >= table[row + 1][column])
		) {
			push("add", right[column]);
			column += 1;
		} else {
			push("remove", left[row]);
			row += 1;
		}
	}
	return result;
}

export function buildAiDiffHunks(lines: readonly AiDiffLine[]): AiDiffHunk[] {
	const hunks: AiDiffHunk[] = [];
	let beforeIndex = 0;
	let current: AiDiffHunk | null = null;
	const finish = () => {
		if (current) {
			hunks.push(current);
			current = null;
		}
	};
	for (const line of lines) {
		if (line.kind === "same") {
			finish();
			beforeIndex += 1;
			continue;
		}
		if (!current)
			current = {
				id: hunks.length,
				start: beforeIndex,
				before: [],
				after: [],
				lines: [],
			};
		current.lines.push(line);
		if (line.kind === "remove") {
			current.before.push(line.text);
			beforeIndex += 1;
		} else {
			current.after.push(line.text);
		}
	}
	finish();
	return hunks;
}

export function cleanAiMarkdown(value: string): string {
	return value
		.trim()
		.replace(/^```(?:markdown|md)?\s*\n([\s\S]*)\n```$/, "$1");
}
