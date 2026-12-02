/**
 * Block scanner for Inkbloom-specific Live Preview widgets.
 *
 * This follows the block-preview model used by SilverBullet
 * (MIT, silverbulletmd/silverbullet@90f93c4a): ordinary Markdown stays in
 * CodeMirror and is decorated by the Atomic inline-preview extension, while
 * rich blocks are replaced by a renderer until the cursor enters them.
 */

export interface AdvancedBlock {
	from: number;
	to: number;
	source: string;
	previewSource: string;
	kind:
		| "frontmatter"
		| "properties"
		| "fence"
		| "container"
		| "inline"
		| "definition";
}

interface SourceLine {
	from: number;
	to: number;
	text: string;
}

const blockLevelTriggers: readonly RegExp[] = [
	/^\s*::[a-z][\w-]*(?:\s|\{|\[|#)/im,
	/^\s*@\[[a-z][\w-]*/im,
	/^\s*<!--\s*@include:/im,
	/^\s*(?:import|export)\s+/m,
	/^\s*<[a-z][\w-]*(?:\s|\/?>)|^\s*<>|^\s*<\/>/im,
	/^\s*\{\s*\/\*/m,
	/^\s*\{\s*[^}\n]+\s*\}/m,
	/^\s*>\s*\[![A-Z]+\]/m,
	/^\s*\$\s*$/m,
	/^\s*\$\$\s*$/m,
	/^\s*\\\[/m,
];

const inlineTriggers: readonly RegExp[] = [
	/<[A-Z][\w.]*(?:\s|\/?>)/u,
	/<(?:kbd|sub|sup|mark|span|abbr|br|img|a)\b/iu,
	/!\[[^\]]*\](?:\([^)\n]*\)|\[[^\]\n]*\])/u,
	/:spoiler\[|:audio-reader\[/iu,
	/\[\+[^\]]+\]/u,
	/\[\^[^\]]+\]/u,
	/==[^=\n]+==\{\./u,
	/\{[^{}\n]+\}/u,
	/\[\[?\+[^\]]+\]/u,
	/^\s*\*\[[^\]]+\]:/mu,
	/\$[^$\n]+\$/u,
];

const definitionStart = /^\s{0,3}(?:\[\^?[^\]]+\]:|\*\[[^\]]+\]:)/u;

function hasContextualSyntax(source: string): boolean {
	if (/!?\[[^\]]*\]\[[^\]]*\]/u.test(source)) return true;
	return source.split("\n").some((line) => {
		// Table separator rows contain `---` but the table widget owns them.
		if (/^\s*\|/.test(line)) return false;
		return /(?:^|\s)-{2,3}(?:\s|$)|\.{3}/u.test(line);
	});
}

function smartPunctuation(source: string): string {
	return source
		.replace(/(\s)-{3}(\s)/gu, "$1\u2014$2")
		.replace(/(\s)-{2}(\s)/gu, "$1\u2013$2")
		.replace(/\.{3}/gu, "\u2026");
}

function sourceLines(source: string): SourceLine[] {
	const lines: SourceLine[] = [];
	let offset = 0;
	while (offset <= source.length) {
		const newline = source.indexOf("\n", offset);
		const end = newline < 0 ? source.length : newline;
		lines.push({
			from: offset,
			to: end,
			text: source.slice(offset, end).replace(/\r$/, ""),
		});
		if (newline < 0) break;
		offset = newline + 1;
	}
	return lines;
}

function fenceMatch(line: string): { marker: string; info: string } | null {
	const match = /^\s{0,3}(`{3,}|~{3,})(.*)$/.exec(line);
	return match ? { marker: match[1], info: match[2].trim() } : null;
}

function containerOpen(line: string): boolean {
	return /^\s{0,3}:{3,}\s*\S/.test(line);
}

function containerClose(line: string): boolean {
	return /^\s{0,3}:{3,}\s*$/.test(line);
}

function blockHasAdvancedSyntax(source: string): {
	advanced: boolean;
	inlineOnly: boolean;
} {
	const isTable = source.split("\n").some((line) => /^\s*\|/.test(line));
	if (isTable) return { advanced: false, inlineOnly: false };
	const blockLevel = blockLevelTriggers.some((pattern) => pattern.test(source));
	const inline = inlineTriggers.some((pattern) => pattern.test(source));
	const contextual = hasContextualSyntax(source);
	return {
		advanced: blockLevel || inline || contextual,
		inlineOnly: inline && !blockLevel && !contextual,
	};
}

function definitionGroups(lines: SourceLine[]) {
	const groups: Array<{ start: number; end: number }> = [];
	const source: string[] = [];
	for (let index = 0; index < lines.length; index++) {
		if (!definitionStart.test(lines[index].text)) continue;
		let end = index;
		while (end + 1 < lines.length) {
			const next = lines[end + 1].text;
			if (!next.trim() || definitionStart.test(next)) break;
			if (!/^(?: {2,}|\t)/.test(next)) break;
			end++;
		}
		groups.push({ start: index, end });
		source.push(
			lines
				.slice(index, end + 1)
				.map((line) => line.text)
				.join("\n"),
		);
		index = end;
	}
	return { groups, source: source.join("\n\n") };
}

function definitionKeys(source: string): string[] {
	return [...source.matchAll(/^\s{0,3}\[(\^?[^\]]+)\]:/gmu)].map(
		(match) => match[1],
	);
}

function htmlBlockTag(line: string): string | null {
	if (/^\s*<>/.test(line)) return "";
	const match = /^\s*<([a-z][\w-]*)\b/i.exec(line);
	if (!match) return null;
	if (/\/>\s*$/.test(line)) return "";
	return match[1];
}

function htmlBlockClose(
	lines: SourceLine[],
	start: number,
	tag: string,
): number {
	if (tag === "") {
		return lines.findIndex(
			(line, index) => index > start && /<\/>\s*$/.test(line.text),
		);
	}
	const close = new RegExp(`</${tag}\\s*>`, "i");
	return lines.findIndex(
		(line, index) => index > start && close.test(line.text),
	);
}

export function scanAdvancedBlocks(source: string): AdvancedBlock[] {
	const lines = sourceLines(source);
	const blocks: AdvancedBlock[] = [];
	let index = 0;
	const definitions = definitionGroups(lines);
	const keys = definitionKeys(definitions.source);

	const withDefinitions = (blockSource: string) =>
		definitions.source
			? `${blockSource}\n\n${definitions.source}`
			: blockSource;
	const referencesDefinition = (blockSource: string) =>
		keys.some((key) => blockSource.includes(`[${key}]`));

	const add = (start: number, end: number, kind: AdvancedBlock["kind"]) => {
		const from = lines[start].from;
		const to = lines[end].to;
		if (to <= from) return;
		const blockSource = source.slice(from, to);
		blocks.push({
			from,
			to,
			source: blockSource,
			previewSource:
				kind === "definition"
					? ""
					: kind === "properties"
						? blockSource
						: withDefinitions(blockSource),
			kind,
		});
	};

	if (lines[0]?.text.trim() === "---") {
		const close = lines.findIndex(
			(line, lineIndex) => lineIndex > 0 && line.text.trim() === "---",
		);
		if (close > 0) {
			// Frontmatter is rendered as a local properties panel. Its values
			// are never posted to the Markdown/MDX preview renderer.
			add(0, close, "properties");
			index = close + 1;
		}
	}

	while (index < lines.length) {
		if (!lines[index].text.trim()) {
			index++;
			continue;
		}
		const definition = definitions.groups.find(
			(group) => group.start === index,
		);
		if (definition) {
			add(definition.start, definition.end, "definition");
			index = definition.end + 1;
			continue;
		}
		const fence = fenceMatch(lines[index].text);
		if (fence) {
			const marker = fence.marker[0];
			const length = fence.marker.length;
			let close = lines.length - 1;
			for (let cursor = index + 1; cursor < lines.length; cursor++) {
				const candidate = lines[cursor].text;
				const closing = new RegExp(
					`^\\s{0,3}${marker === "`" ? "`" : "~"}{${length},}\\s*$`,
				);
				if (closing.test(candidate)) {
					close = cursor;
					break;
				}
			}
			add(index, close, "fence");
			index = close + 1;
			continue;
		}
		if (containerOpen(lines[index].text)) {
			let depth = 1;
			let close = lines.length - 1;
			for (let cursor = index + 1; cursor < lines.length; cursor++) {
				if (containerOpen(lines[cursor].text)) depth++;
				if (containerClose(lines[cursor].text)) {
					depth--;
					if (depth === 0) {
						close = cursor;
						break;
					}
				}
			}
			add(index, close, "container");
			index = close + 1;
			continue;
		}
		const tag = htmlBlockTag(lines[index].text);
		if (tag !== null) {
			if (tag === "" && /\/>\s*$/.test(lines[index].text)) {
				add(index, index, "container");
				index++;
				continue;
			}
			if (
				tag !== "" &&
				new RegExp(`</${tag}\\s*>`, "i").test(lines[index].text)
			) {
				add(index, index, "container");
				index++;
				continue;
			}
			const close = htmlBlockClose(lines, index, tag);
			if (close >= 0) {
				add(index, close, "container");
				index = close + 1;
				continue;
			}
		}

		let end = index;
		while (end + 1 < lines.length && lines[end + 1].text.trim()) end++;
		const blockSource = lines
			.slice(index, end + 1)
			.map((line) => line.text)
			.join("\n");
		const classification = blockHasAdvancedSyntax(blockSource);
		const tableBlock = /^\s*\|/m.test(blockSource);
		if (
			!tableBlock &&
			(classification.advanced || referencesDefinition(blockSource))
		) {
			const first = lines[index];
			const last = lines[end];
			blocks.push({
				from: first.from,
				to: last.to,
				source: source.slice(first.from, last.to),
				previewSource: withDefinitions(
					hasContextualSyntax(blockSource)
						? smartPunctuation(blockSource)
						: blockSource,
				),
				kind:
					referencesDefinition(blockSource) || !classification.inlineOnly
						? "container"
						: "inline",
			});
		}
		index = end + 1;
	}

	return blocks;
}
