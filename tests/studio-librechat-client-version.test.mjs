import assert from "node:assert/strict";
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import { test } from "node:test";
import {
	clientEntryPoint,
	readRunningEntryPoint,
} from "../scripts/studio/librechat-client-version.mjs";

test("extracts the hashed LibreChat client entry from an index document", () => {
	assert.equal(
		clientEntryPoint(
			'<html><head><script type="module" crossorigin src="./assets/index.B5PU2i8M.js"></script></head></html>',
		),
		"assets/index.B5PU2i8M.js",
	);
	assert.equal(
		clientEntryPoint(
			'<script src="/assets/index.Abc_123-.js?v=1"></script>',
		),
		"assets/index.Abc_123-.js",
	);
	assert.equal(clientEntryPoint("<html>not LibreChat</html>"), null);
});

test("reads the running entry through compressed HTTP", async () => {
	const body = gzipSync(
		Buffer.from(
			'<script type="module" src="./assets/index.CurrentHash.js"></script>',
		),
	);
	const server = createServer((_request, response) => {
		response.writeHead(200, {
			"content-type": "text/html; charset=utf-8",
			"content-encoding": "gzip",
		});
		response.end(body);
	});
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	const address = server.address();
	if (!address || typeof address === "string") {
		server.close();
		throw new Error("Mock server did not bind");
	}
	try {
		assert.deepEqual(
			await readRunningEntryPoint(`http://127.0.0.1:${address.port}/`),
			{
				reachable: true,
				status: 200,
				entry: "assets/index.CurrentHash.js",
			},
		);
	} finally {
		await new Promise((resolve, reject) =>
			server.close((error) => (error ? reject(error) : resolve())),
		);
	}
});
