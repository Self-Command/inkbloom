/**
 * Local authoring service for Shirone's TypeScript data modules.
 *
 * The service never edits free-form source. It replaces only the array
 * initializer of the fixed `export const <module>Data = [...]` declarations,
 * after validating the requested value and the current file hash.
 */

import { createHash, randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, join, resolve } from "node:path";
import ts from "typescript";
import type { ViteDevServer } from "vite";
import {
	fieldDefinitionsFor,
	type StudioDataFieldDefinition,
	type StudioDataModuleDefinition,
	type StudioDataModuleId,
	studioDataModuleDefinition,
	studioDataModuleIds,
	studioDataModules,
} from "../components/organisms/affine-studio/data-schemas.ts";
import {
	isLoopbackStudioRequest,
	isSameLoopbackOrigin,
} from "./studio-request.ts";

const MAX_BODY_BYTES = 1_000_000;
const MAX_ITEMS = 2_000;
const forbiddenKeys = new Set(["__proto__", "constructor", "prototype"]);

export interface StudioDataModulePayload {
	id: StudioDataModuleId;
	sourcePath: string;
	hash: string;
	items: unknown[];
	fields: readonly StudioDataFieldDefinition[];
}

export interface StudioDataWriteInput {
	id: string;
	items: unknown[];
	expectedHash: string;
}

export interface StudioDataWriteResult {
	id: StudioDataModuleId;
	sourcePath: string;
	hash: string;
	items: unknown[];
}

export interface StudioDataService {
	load: () => Promise<StudioDataModulePayload[]>;
	write: (input: StudioDataWriteInput) => Promise<StudioDataWriteResult>;
}

export class StudioDataError extends Error {
	readonly code:
		| "invalid-request"
		| "invalid-module"
		| "invalid-data"
		| "hash-conflict"
		| "write-failed";
	readonly status: number;

	constructor(
		code:
			| "invalid-request"
			| "invalid-module"
			| "invalid-data"
			| "hash-conflict"
			| "write-failed",
		message: string,
		status: number,
	) {
		super(message);
		this.name = "StudioDataError";
		this.code = code;
		this.status = status;
	}
}

const hash = (source: string) =>
	createHash("sha256").update(source, "utf8").digest("hex");

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function nodePosition(node: ts.Node, source: ts.SourceFile): number {
	return node.getStart(source);
}

function findDataArray(
	source: string,
	definition: StudioDataModuleDefinition,
): { sourceFile: ts.SourceFile; array: ts.ArrayLiteralExpression } {
	const sourceFile = ts.createSourceFile(
		definition.sourcePath,
		source,
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.TS,
	);
	for (const statement of sourceFile.statements) {
		if (!ts.isVariableStatement(statement)) continue;
		for (const declaration of statement.declarationList.declarations) {
			if (
				!ts.isIdentifier(declaration.name) ||
				declaration.name.text !== definition.exportName
			)
				continue;
			if (
				!declaration.initializer ||
				!ts.isArrayLiteralExpression(declaration.initializer)
			)
				throw new StudioDataError(
					"invalid-data",
					`${definition.exportName} must be an array literal`,
					422,
				);
			return { sourceFile, array: declaration.initializer };
		}
	}
	throw new StudioDataError(
		"invalid-data",
		`Could not find export const ${definition.exportName}`,
		422,
	);
}

function literalValue(node: ts.Expression): unknown {
	if (ts.isStringLiteralLike(node)) return node.text;
	if (ts.isNumericLiteral(node)) return Number(node.text);
	if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
	if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
	if (node.kind === ts.SyntaxKind.NullKeyword) return null;
	if (
		ts.isPrefixUnaryExpression(node) &&
		node.operator === ts.SyntaxKind.MinusToken &&
		ts.isNumericLiteral(node.operand)
	)
		return -Number(node.operand.text);
	if (ts.isArrayLiteralExpression(node))
		return node.elements.map((element) => literalValue(element));
	if (ts.isObjectLiteralExpression(node)) {
		const value: Record<string, unknown> = {};
		for (const property of node.properties) {
			if (!ts.isPropertyAssignment(property))
				throw new StudioDataError(
					"invalid-data",
					"Data arrays may contain only static literal objects and values",
					422,
				);
			const name = property.name;
			const key =
				ts.isIdentifier(name) || ts.isStringLiteralLike(name)
					? name.text
					: ts.isNumericLiteral(name)
						? name.text
						: "";
			if (!key || forbiddenKeys.has(key))
				throw new StudioDataError("invalid-data", "Forbidden object key", 422);
			value[key] = literalValue(property.initializer);
		}
		return value;
	}
	throw new StudioDataError(
		"invalid-data",
		"Data arrays may contain only static literal values",
		422,
	);
}

function readArray(
	source: string,
	definition: StudioDataModuleDefinition,
): unknown[] {
	const { array } = findDataArray(source, definition);
	const value = literalValue(array);
	if (!Array.isArray(value))
		throw new StudioDataError(
			"invalid-data",
			"Data export must be an array",
			422,
		);
	return value;
}

function localPathOrUrl(value: string): boolean {
	if (
		value.startsWith("/") ||
		value.startsWith("#") ||
		value.startsWith("./") ||
		value.startsWith("../") ||
		value.startsWith("assets/") ||
		value.startsWith("images/")
	)
		return true;
	try {
		const parsed = new URL(value);
		return parsed.protocol === "http:" || parsed.protocol === "https:";
	} catch {
		return false;
	}
}

function validateField(
	value: unknown,
	field: StudioDataFieldDefinition,
	path: string,
): void {
	if (value === undefined) {
		if (field.required)
			throw new StudioDataError("invalid-data", `${path} is required`, 422);
		return;
	}
	if (typeof value === "string" && value.length > 100_000)
		throw new StudioDataError("invalid-data", `${path} is too long`, 422);
	switch (field.type) {
		case "text":
		case "textarea":
		case "icon":
			if (typeof value !== "string")
				throw new StudioDataError("invalid-data", `${path} must be text`, 422);
			return;
		case "url":
		case "media":
			if (typeof value !== "string" || !localPathOrUrl(value))
				throw new StudioDataError(
					"invalid-data",
					`${path} must be a local path or HTTP(S) URL`,
					422,
				);
			return;
		case "number":
			if (
				typeof value !== "number" ||
				!Number.isFinite(value) ||
				(field.integer && !Number.isInteger(value)) ||
				(field.min !== undefined && value < field.min) ||
				(field.max !== undefined && value > field.max)
			)
				throw new StudioDataError("invalid-data", `${path} is invalid`, 422);
			return;
		case "boolean":
			if (typeof value !== "boolean")
				throw new StudioDataError(
					"invalid-data",
					`${path} must be boolean`,
					422,
				);
			return;
		case "string-array":
			if (
				!Array.isArray(value) ||
				value.some((entry) => typeof entry !== "string")
			)
				throw new StudioDataError(
					"invalid-data",
					`${path} must be a string array`,
					422,
				);
			return;
		case "object-array":
			if (!Array.isArray(value) || !field.itemFields)
				throw new StudioDataError(
					"invalid-data",
					`${path} must be an object array`,
					422,
				);
			value.forEach((entry, index) => {
				if (!isRecord(entry))
					throw new StudioDataError(
						"invalid-data",
						`${path}[${index}] must be an object`,
						422,
					);
				for (const child of field.itemFields ?? [])
					validateField(
						entry[child.key],
						child,
						`${path}[${index}].${child.key}`,
					);
			});
			return;
	}
}

function validateValueKeys(value: unknown, path = "items"): void {
	if (Array.isArray(value)) {
		for (const [index, entry] of value.entries())
			validateValueKeys(entry, `${path}[${index}]`);
		return;
	}
	if (!isRecord(value)) return;
	for (const key of Object.keys(value)) {
		if (forbiddenKeys.has(key))
			throw new StudioDataError(
				"invalid-data",
				`${path}.${key} is forbidden`,
				422,
			);
		validateValueKeys(value[key], `${path}.${key}`);
	}
}

function stableScalar(
	item: Record<string, unknown>,
	key: string,
): string | null {
	const value = item[key];
	if (typeof value === "string" && value.trim()) return value.trim();
	if (typeof value === "number" && Number.isFinite(value)) return String(value);
	return null;
}

function validateItems(
	definition: StudioDataModuleDefinition,
	items: unknown[],
): void {
	if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS)
		throw new StudioDataError(
			"invalid-data",
			`items must contain between 1 and ${MAX_ITEMS} entries`,
			422,
		);
	const fields = fieldDefinitionsFor(definition);
	const uniqueFields =
		definition.id === "friends"
			? ["id"]
			: definition.id === "projects"
				? ["key"]
				: definition.id === "compass"
					? ["key"]
					: ["id"];
	const seen = new Map<string, Set<string>>();
	items.forEach((item, index) => {
		if (!isRecord(item))
			throw new StudioDataError(
				"invalid-data",
				`items[${index}] must be an object`,
				422,
			);
		for (const field of fields.values())
			validateField(item[field.key], field, `items[${index}].${field.key}`);
		if (!String(item[definition.titleField] ?? "").trim())
			throw new StudioDataError(
				"invalid-data",
				`items[${index}].${definition.titleField} cannot be empty`,
				422,
			);
		for (const key of uniqueFields) {
			const value = stableScalar(item, key);
			if (!value) continue;
			const values = seen.get(key) ?? new Set<string>();
			if (values.has(value))
				throw new StudioDataError(
					"invalid-data",
					`Duplicate ${key}: ${value}`,
					422,
				);
			values.add(value);
			seen.set(key, values);
		}
	});
}

function serializeItems(items: unknown[]): string {
	return JSON.stringify(items, null, "\t");
}

function rewriteArray(
	source: string,
	definition: StudioDataModuleDefinition,
	items: unknown[],
): string {
	const { array } = findDataArray(source, definition);
	const start = nodePosition(array, array.getSourceFile());
	const end = array.getEnd();
	return `${source.slice(0, start)}${serializeItems(items)}${source.slice(end)}`;
}

export function createStudioData(root: string): StudioDataService {
	const projectRoot = resolve(root);
	const fileFor = (definition: StudioDataModuleDefinition) =>
		join(projectRoot, ...definition.sourcePath.split("/"));

	async function loadModule(
		definition: StudioDataModuleDefinition,
	): Promise<StudioDataModulePayload> {
		const source = await readFile(fileFor(definition), "utf8");
		const items = readArray(source, definition);
		validateItems(definition, items);
		return {
			id: definition.id,
			sourcePath: definition.sourcePath,
			hash: hash(source),
			items,
			fields: definition.fields,
		};
	}

	async function load(): Promise<StudioDataModulePayload[]> {
		return Promise.all(studioDataModules.map(loadModule));
	}

	async function write(
		input: StudioDataWriteInput,
	): Promise<StudioDataWriteResult> {
		if (!studioDataModuleIds.includes(input.id as StudioDataModuleId))
			throw new StudioDataError("invalid-module", "Unknown data module", 404);
		if (!/^[a-f0-9]{64}$/i.test(input.expectedHash))
			throw new StudioDataError(
				"invalid-request",
				"expectedHash must be a SHA-256 digest",
				400,
			);
		if (!Array.isArray(input.items))
			throw new StudioDataError(
				"invalid-request",
				"items must be an array",
				400,
			);
		const definition = studioDataModuleDefinition(
			input.id as StudioDataModuleId,
		);
		validateValueKeys(input.items);
		validateItems(definition, input.items);
		const file = fileFor(definition);
		const source = await readFile(file, "utf8");
		if (hash(source) !== input.expectedHash)
			throw new StudioDataError(
				"hash-conflict",
				"The source file changed; reload before saving",
				409,
			);
		const candidate = rewriteArray(source, definition, input.items);
		const reparsed = readArray(candidate, definition);
		validateItems(definition, reparsed);
		if (JSON.stringify(reparsed) !== JSON.stringify(input.items))
			throw new StudioDataError(
				"write-failed",
				"The serialized data did not round-trip",
				500,
			);

		const temporary = join(dirname(file), `.studio-data-${randomUUID()}.tmp`);
		try {
			await writeFile(temporary, candidate, "utf8");
			const latest = await readFile(file, "utf8");
			if (hash(latest) !== input.expectedHash)
				throw new StudioDataError(
					"hash-conflict",
					"The source file changed while saving; reload before retrying",
					409,
				);
			await rename(temporary, file);
		} catch (error) {
			await rm(temporary, { force: true });
			if (error instanceof StudioDataError) throw error;
			throw new StudioDataError(
				"write-failed",
				error instanceof Error ? error.message : "Data write failed",
				500,
			);
		}
		return {
			id: definition.id,
			sourcePath: definition.sourcePath,
			hash: hash(candidate),
			items: input.items,
		};
	}

	return { load, write };
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
	res.statusCode = status;
	res.setHeader("Content-Type", "application/json; charset=utf-8");
	res.setHeader("Cache-Control", "no-store");
	res.end(JSON.stringify(payload));
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
	return new Promise((resolveBody, rejectBody) => {
		const chunks: Buffer[] = [];
		let size = 0;
		req.on("data", (chunk: Buffer) => {
			size += chunk.length;
			if (size > MAX_BODY_BYTES) {
				rejectBody(
					new StudioDataError(
						"invalid-request",
						"Request body exceeds 1 MB",
						413,
					),
				);
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => {
			try {
				resolveBody(JSON.parse(Buffer.concat(chunks).toString("utf8")));
			} catch {
				rejectBody(
					new StudioDataError("invalid-request", "Invalid JSON body", 400),
				);
			}
		});
		req.on("error", rejectBody);
	});
}

export function registerStudioData(server: ViteDevServer, root: string): void {
	const base = server.config.base.replace(/\/$/, "");
	const service = createStudioData(root);
	server.middlewares.use(`${base}/__studio/data/`, async (req, res) => {
		const rawPath = (req.url ?? "").split("?")[0] || "/";
		const mountPath = `${base}/__studio/data`;
		const routePath = rawPath.startsWith(mountPath)
			? rawPath.slice(mountPath.length) || "/"
			: rawPath;
		const normalizedRoute = routePath.replace(/^\/+|\/+$/g, "");
		if (
			!isLoopbackStudioRequest(req) ||
			!isSameLoopbackOrigin(req, req.headers.origin)
		) {
			sendJson(res, 403, {
				error: { code: "forbidden", message: "Local access only" },
			});
			return;
		}
		if (req.method === "GET") {
			if (normalizedRoute !== "") {
				sendJson(res, 404, {
					error: { code: "not-found", message: "Unknown data endpoint" },
				});
				return;
			}
			try {
				sendJson(res, 200, { modules: await service.load() });
			} catch (error) {
				const status = error instanceof StudioDataError ? error.status : 500;
				sendJson(res, status, {
					error: {
						code: error instanceof StudioDataError ? error.code : "load-failed",
						message: error instanceof Error ? error.message : "Load failed",
					},
				});
			}
			return;
		}
		if (req.method !== "POST") {
			res.setHeader("Allow", "GET, POST");
			sendJson(res, 405, {
				error: { code: "method-not-allowed", message: "Use GET or POST" },
			});
			return;
		}
		if (normalizedRoute !== "write") {
			sendJson(res, 404, {
				error: { code: "not-found", message: "Unknown data endpoint" },
			});
			return;
		}
		if (
			typeof req.headers["content-type"] !== "string" ||
			!req.headers["content-type"].toLowerCase().startsWith("application/json")
		) {
			sendJson(res, 415, {
				error: {
					code: "unsupported-media-type",
					message: "Use application/json",
				},
			});
			return;
		}
		try {
			const body = await readJsonBody(req);
			if (!isRecord(body))
				throw new StudioDataError(
					"invalid-request",
					"JSON object required",
					400,
				);
			const result = await service.write({
				id: typeof body.id === "string" ? body.id : "",
				items: Array.isArray(body.items) ? body.items : [],
				expectedHash:
					typeof body.expectedHash === "string" ? body.expectedHash : "",
			});
			sendJson(res, 200, {
				...result,
				fields: studioDataModuleDefinition(result.id as StudioDataModuleId)
					.fields,
			});
		} catch (error) {
			const status = error instanceof StudioDataError ? error.status : 500;
			sendJson(res, status, {
				error: {
					code: error instanceof StudioDataError ? error.code : "write-failed",
					message: error instanceof Error ? error.message : "Write failed",
				},
			});
		}
	});
}
