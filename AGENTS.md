# Working on Gapline

This is the shared repository guide for coding agents. `CLAUDE.md` imports this file.
See `README.md` for features, configuration and user guides.
See `CONTRIBUTING.md` for contributor setup, `docs/architecture.md` for code navigation,
and `docs/troubleshooting.md` for common problems.

## Project structure

Gapline is a self-hosted Formula 1 dashboard for live timing, replays, strategy, stream
overlays and F1 25 game telemetry. It is a TypeScript/ESM pnpm workspace.

- `packages/core`: shared feed types, delta merging, reducer, selectors, strategy maths and
  WebSocket protocol.
- `apps/server`: Fastify/WebSocket server, data sources, recording, timelines, replay and
  game telemetry.
- `apps/web`: React, Vite and Tailwind dashboard.
- `apps/extension`: browser extension that sends the F1 TV token to the dashboard.
- `e2e`: Playwright tests against the built app with synthetic demo data.

Every data source becomes a timeline of F1-format topic events. The shared reducer turns
those events into state. Live playback uses a cursor at now minus the broadcast delay;
replays use a movable cursor. Both use the same WebSocket protocol. Keep source-specific
conversion in the server and shared timing/strategy logic in core.

## Local development

Use Node.js 22.12+ and the pnpm version pinned in `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm dev          # server :3000, web :5173; Vite proxies /api and /ws
```

For a session without live credentials:

```sh
pnpm demo
LIVE_SOURCE=simulate:demo-race pnpm dev
```

`pnpm build` builds the extension, web app and server, in that order. `pnpm start` runs the
built server. Configuration is documented in `.env.example`; recordings and caches live
in `data/` by default.

## Making changes

- Follow nearby code and keep changes focused on the requested behavior.
- Cover behavior changes with relevant Vitest tests beside the implementation or
  Playwright tests in `e2e`. Prefer synthetic fixtures over live services or credentials.
- Check shared timing changes against both live and replay behavior, including seeking
  and broadcast delay where relevant.
- Put user-facing dashboard text in `apps/web/src/i18n` and update all six languages:
  English, German, Spanish, French, Italian and Portuguese.
- Update `README.md` and `.env.example` when features or configuration change.
- Note user-visible changes under **Unreleased** in `CHANGELOG.md`.
- Keep tokens, local recordings, caches and generated build output out of commits.
  Signed Firefox releases are the intentional exception described below.

## Validation

Run these checks from the repository root before pushing finished work:

```sh
pnpm format:check
pnpm docs:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm e2e
```

Playwright needs the built app and Chromium (`pnpm exec playwright install chromium` if
missing). Its configuration starts the test server on port 3100 and creates demo data in
`e2e/.data`; no manually started server or F1 TV token is needed.

Use targeted checks while iterating. Format changed files with Prettier rather than
reformatting unrelated files. Report any failed or unavailable checks accurately.

## Delivering finished work

Finished work goes to `main` through a pull request that the maintainer reviews and merges.
Never push to `main` directly.

1. Work on a branch named `testing/<short-description>` in kebab-case that says what the
   change does, such as `testing/discord-webhooks`. Don't use `claude/…` or placeholder
   names.
2. Commit the task's changes on that branch and push it once the checks above pass. Leave
   unrelated local changes out of the commit.
3. Open a pull request into `main` that follows `.github/pull_request_template.md`, and
   list the checks you ran and their results.
4. Check the `CI` workflow on the pull request and fix failures by pushing to the same
   branch. Don't report the work as ready while required checks are failing or still
   pending. If `main` has advanced and conflicts, merge `origin/main` into the branch,
   resolve the conflicts, rerun the checks and push again.
5. Leave merging to the maintainer.

## Browser extension releases

`pnpm build` produces per-browser extension zips in `apps/extension/dist`.

- Raise the version in `apps/extension/package.json` for every upload to addons.mozilla.org
  or the Chrome Web Store; both reject previously uploaded versions.
- Follow `apps/extension/store/README.md` for Chrome Web Store packaging and listing details.
- Follow `apps/extension/signed/README.md` for Firefox signing. Store Mozilla-signed builds
  as `apps/extension/signed/gapline-extension-firefox-<version>.xpi`.
- The dashboard offers a signed `.xpi` only when it matches the current version's build
  exactly. Extension changes fall back to the unsigned zip until the new build is signed.
