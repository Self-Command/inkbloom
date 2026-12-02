import {
	cleanupFixtureServer,
	hasFixtureBackup,
	restoreFixtures,
} from "../scripts/tests/fixture-content.mjs";

export default async function globalTeardown() {
	cleanupFixtureServer();
	for (let attempt = 0; attempt < 40; attempt += 1) {
		if (!hasFixtureBackup()) return;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	if (hasFixtureBackup()) restoreFixtures();
}
