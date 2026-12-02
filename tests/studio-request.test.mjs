import assert from "node:assert/strict";
import test from "node:test";
import {
	isLoopbackStudioRequest,
	isSameLoopbackOrigin,
} from "../src/integration/studio-request.ts";

const request = (host, origin) => ({
	headers: { host, ...(origin ? { origin } : {}) },
});

test("authoring endpoints accept only loopback hosts and matching loopback origins", () => {
	for (const host of ["127.0.0.1:4321", "localhost:4321", "[::1]:4321"])
		assert.equal(isLoopbackStudioRequest(request(host)), true, host);
	for (const host of ["attacker.example:4321", "192.168.1.10:4321", ""])
		assert.equal(isLoopbackStudioRequest(request(host)), false, host);

	assert.equal(
		isSameLoopbackOrigin(
			request("127.0.0.1:4321", "http://127.0.0.1:4321"),
			"http://127.0.0.1:4321",
		),
		true,
	);
	assert.equal(
		isSameLoopbackOrigin(
			request("127.0.0.1:4321", "https://attacker.example"),
			"https://attacker.example",
		),
		false,
	);
	assert.equal(
		isSameLoopbackOrigin(
			request("127.0.0.1:4321", "http://127.0.0.1:4322"),
			"http://127.0.0.1:4322",
		),
		false,
	);
	assert.equal(
		isSameLoopbackOrigin(request("127.0.0.1:4321"), undefined),
		true,
	);
});
