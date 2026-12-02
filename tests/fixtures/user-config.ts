/**
 * Test-only configuration bridge.
 *
 * The E2E suite exercises the theme's default feature set with deterministic
 * fixture content. Production personalization lives in `content/config/*.yaml`
 * and must not leak into these tests.
 */
export const userConfigOverrides: Readonly<Record<string, unknown>> = {};

export const userConfigSources: readonly string[] = [];
