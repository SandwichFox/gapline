# Working on Gapline

This is the shared development and workflow guide for the repository.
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
- Note user-visible changes under **Unreleased** in `CHANGELOG.md`. Do not raise version
  numbers as part of a change; see [Versions and releases](#versions-and-releases).
- Keep tokens, local recordings, caches and generated build output out of commits.
  Signed Firefox releases are the intentional exception described below.
- Never mention AI agents, LLMs or that code is generated anywhere in code, comments,
  documentation, commit messages (including `Co-authored-by` trailers), branch names or
  pull requests.

## Validation

Run these checks from the repository root before pushing a branch for review:

```sh
pnpm format:check
pnpm docs:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm e2e
```

`pnpm actions --ci` runs all of these in one go (see
[Run the workflows locally](CONTRIBUTING.md#run-the-workflows-locally)).

Playwright needs the built app and Chromium (`pnpm exec playwright install chromium` if
missing). Its configuration starts the test server on port 3100 and creates demo data in
`e2e/.data`; no manually started server or F1 TV token is needed.

Use targeted checks while iterating. Format changed files with Prettier rather than
reformatting unrelated files. Report any failed or unavailable checks accurately.

## Branches and pull requests

Never push or merge to `main` yourself. Every change goes through a pull request that the
maintainer reviews and merges.

1. Work on a branch under `testing/` with a short, descriptive English name in kebab-case,
   for example `testing/discord-webhooks`. Never use tool-prefixed branches or random
   placeholder names such as `fervent-brahmagupta-9shmnf`. If a session starts on such a
   branch, rename it before the first push.
2. Commit only the task's changes, run the checks above and push the branch. Write commit
   messages as [Conventional Commits](https://www.conventionalcommits.org/), for example
   `feat(web): add rain radar panel` or `docs: shorten the README`. Do not add
   `Co-authored-by` trailers or any agent/tool attribution to commit messages.
3. Open a pull request against `main` using `.github/pull_request_template.md`, and list
   the checks you ran and their results without any generated-by or agent footers. Start
   the description with the template's first heading: no "Requested by" attribution line,
   hidden attribution comment or session/thread link at the top.
4. Watch the `CI` run on the pull request and fix failures on the same branch. When GitHub Actions
   can't run, run `pnpm actions --ci` instead and note its result in the pull request. The
   `Docker image` workflow runs only on `main` and version tags, not on pull requests. If
   `main` has advanced, merge `origin/main` into the branch, resolve conflicts, rerun the
   checks and push again. Never force-push a branch someone else is using.
5. Leave reviewing and merging to the maintainer. Do not report a change as delivered
   while required checks are failing or still pending.

## Versions and releases

Changes are bundled into releases instead of each one becoming a version.

- Collect changes under **Unreleased** in `CHANGELOG.md`. Leave the version in the
  `package.json` files, git tags and GitHub releases alone in regular pull requests.
- Prepare a release only when the maintainer asks for one, in its own pull request, as
  described in [Release a version](CONTRIBUTING.md#release-a-version). A release groups
  everything under **Unreleased** since the previous version.
- Bundle extension changes the same way: raise the extension version only when the
  maintainer wants a new store upload or Firefox signing, not with each extension change.

## Browser extension releases

`pnpm build` produces per-browser extension zips in `apps/extension/dist`.

- Raise the version in `apps/extension/package.json` once per upload to addons.mozilla.org
  or the Chrome Web Store, covering all extension changes since the last upload; both stores
  reject previously uploaded versions.
- Follow `apps/extension/store/README.md` for Chrome Web Store packaging and listing details.
- Follow `apps/extension/signed/README.md` for Firefox signing. Store Mozilla-signed builds
  as `apps/extension/signed/gapline-extension-firefox-<version>.xpi`.
- The dashboard offers a signed `.xpi` only when it matches the current version's build
  exactly. Extension changes fall back to the unsigned zip until the new build is signed.
