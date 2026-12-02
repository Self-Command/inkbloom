# E2E content fixtures

These files are mounted only while Playwright is running.

- `content/` is copied into `src/content/` by `scripts/tests/site-server.mjs`.
- `user-config.ts` replaces `src/user/user-config.ts` with empty overrides so
  tests use the theme defaults rather than production personalization.
- `public/` is merged into a temporary public root and exposed through
  `INKBLOOM_PUBLIC_ROOT`.

The real site never reads this directory. The teardown restores production
content even when the dev server is killed unexpectedly.
