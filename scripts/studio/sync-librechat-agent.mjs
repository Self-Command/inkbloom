import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const app = join(root, "tools", "librechat");
const requireFromLibreChat = createRequire(join(app, "package.json"));
const { MongoClient } = requireFromLibreChat("mongodb");

async function mongoUri() {
	if (process.env.MONGO_URI?.trim()) return process.env.MONGO_URI.trim();
	const source = await readFile(join(app, ".env"), "utf8");
	const match = /^MONGO_URI\s*=\s*(.+)$/m.exec(source);
	if (!match) {
		throw new Error(
			"[librechat] MONGO_URI is missing; cannot synchronize the Inkbloom assistant policy.",
		);
	}
	return match[1].trim().replace(/^(['"])(.*)\1$/, "$2");
}

const spec = JSON.parse(
	await readFile(join(root, "scripts", "studio", "librechat-agent-spec.json"), "utf8"),
);
if (
	typeof spec.provider !== "string" ||
	typeof spec.instructions !== "string" ||
	!Array.isArray(spec.agents) ||
	spec.agents.length === 0 ||
	!Array.isArray(spec.tools) ||
	!Array.isArray(spec.mcpServerNames)
) {
	throw new Error("[librechat] Invalid Inkbloom assistant specification.");
}
for (const agent of spec.agents) {
	if (
		typeof agent.id !== "string" ||
		typeof agent.name !== "string" ||
		typeof agent.description !== "string" ||
		typeof agent.model !== "string"
	) {
		throw new Error("[librechat] Invalid Inkbloom assistant variant.");
	}
}

const client = new MongoClient(await mongoUri(), {
	serverSelectionTimeoutMS: 8_000,
});
try {
	await client.connect();
	const collection = client.db().collection("agents");
	const template = await collection.findOne({ id: spec.agents[0].id });
	if (!template) {
		throw new Error(
			"[librechat] Inkbloom base assistant is missing from MongoDB. Restore it with the documented agent provisioning data before starting AI.",
		);
	}
	for (const agent of spec.agents) {
		const fields = {
			name: agent.name,
			description: agent.description,
			instructions: spec.instructions,
			provider: spec.provider,
			model: agent.model,
			model_parameters: spec.modelParameters ?? template.model_parameters ?? {},
			tools: spec.tools,
			mcpServerNames: spec.mcpServerNames,
			...(Array.isArray(spec.conversationStarters)
				? { conversation_starters: spec.conversationStarters }
				: {}),
			updatedAt: new Date(),
		};
		const result = await collection.updateOne({ id: agent.id }, { $set: fields });
		let agentDocumentId = template._id;
		if (result.matchedCount === 0) {
			const { _id, versions: _versions, ...rest } = template;
			const inserted = await collection.insertOne({
				...rest,
				...fields,
				id: agent.id,
				versions: [],
				createdAt: new Date(),
				__v: 0,
			});
			agentDocumentId = inserted.insertedId;
		} else {
			const current = await collection.findOne({ id: agent.id }, { projection: { _id: 1 } });
			if (current?._id) {
				agentDocumentId = current._id;
			}
		}
		/** Agent resources are ACL-gated. Copy the operator's grants from the
		 *  reviewed base assistant so a freshly provisioned variant is visible
		 *  to the same local account without running a manual migration. */
		const acl = client.db().collection("aclentries");
		for (const resourceType of ["agent", "remoteAgent"]) {
			const exists = await acl.findOne({
				resourceId: agentDocumentId,
				resourceType,
				principalType: "user",
			});
			if (exists) continue;
			const grant = await acl.findOne({
				resourceId: template._id,
				resourceType,
				principalType: "user",
			});
			if (!grant) continue;
			const { _id, ...grantFields } = grant;
			await acl.insertOne({
				...grantFields,
				resourceId: agentDocumentId,
				grantedAt: new Date(),
				createdAt: new Date(),
				updatedAt: new Date(),
			});
		}
	}
	console.log(
		`[librechat] Inkbloom assistant variants synchronized (${spec.agents.length})`,
	);
} finally {
	await client.close();
}
