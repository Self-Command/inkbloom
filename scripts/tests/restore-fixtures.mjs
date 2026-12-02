import { restoreFixtures } from "./fixture-content.mjs";

const restored = restoreFixtures();
console.log(
	restored
		? "[test-fixtures] production content restored"
		: "[test-fixtures] no interrupted fixture backup found",
);
