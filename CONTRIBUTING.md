# Contributing to Gapline

Start with the [README](README.md) for setup and features, and the
[architecture guide](docs/architecture.md) to find the code involved in your change.
Coding agents should also follow [AGENTS.md](AGENTS.md).

## Set up a development environment

Use Node.js 22.12+ and the pnpm version pinned in `package.json`. From the repository root:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm demo
LIVE_SOURCE=simulate:demo-race pnpm dev
```

Open `http://localhost:5173`. Vite proxies API and WebSocket requests to the server on
port 3000. The demo uses fictional drivers and teams and needs no F1 TV subscription.
See [.env.example](.env.example) for optional configuration.

For game telemetry development, leave the server running and send a synthetic race:

```sh
pnpm --filter @gapline/server game:demo
```

Switch the dashboard's Live page to F1 25 to view it.

## Make a focused change

Describe the behavior you want to change and keep unrelated cleanup separate. Follow the
patterns in nearby code. Put reusable timing and strategy logic in `packages/core`; keep
external data-source conversion in `apps/server` and presentation in `apps/web`.

Add regression coverage for behavior changes. Unit tests live beside the implementation;
end-to-end tests live in `e2e`. Use synthetic data where possible so tests do not depend on
an active race, a subscription or an external service.

For dashboard text, update all six files in `apps/web/src/i18n`: `en`, `de`, `es`, `fr`,
`it` and `pt`. For configuration or user-visible behavior, update `.env.example` and the
relevant README section. Extension releases have additional
[Chrome](apps/extension/store/README.md) and [Firefox](apps/extension/signed/README.md) steps.

After a visible design change, run `pnpm build` and then `pnpm screenshots` to retake the
documentation screenshots from the demo data, or name some: `pnpm screenshots dashboard`.
`game.webp` and `game-setup.webp` are not retaken: the game shot's real track map needs a
session of the game.

## Validate the change

Run from the repository root:

```sh
pnpm format:check
pnpm docs:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium  # first-time browser setup
pnpm e2e
```

Playwright starts its own server on port 3100 and recreates `e2e/.data` with demo sessions.
Build first, and keep that port free. Never put personal recordings in `e2e/.data`.
CI splits the end-to-end tests across three jobs in the official Playwright image; run one
part locally with `pnpm e2e --shard=1/3`. When a test has to wait for a timer in the app,
such as a poll or a widget's turn, move the page's clock on with `page.clock` instead of
waiting in real time.

### Run the workflows locally

`pnpm actions` runs what the GitHub workflows run, on your computer, with a live view of each
job, its steps and the last lines of output. Without options it opens a menu to pick the jobs.
Every step's full output goes to `.actions/<time>/`.

```sh
pnpm actions                       # pick in a menu
pnpm actions --ci                  # format, docs, lint, typecheck, unit tests, build and e2e
pnpm actions --docker              # the image for amd64 and arm64, with its smoke test
pnpm actions --ci --docker --push  # all checks, then the image pushed to ghcr.io
```

The format check, typecheck and unit tests run side by side after one `pnpm install`; the build
and e2e wait for the format check, and the image waits for every check you picked, so a failed
check never gets pushed. On a Mac, the Docker step starts Docker Desktop if it isn't running.
Images build with a `docker-container` buildx builder called `gapline`; amd64 is emulated on Apple
silicon and slower, and `--platform=arm64` builds only one. Pushing needs `docker login ghcr.io`
with a token that has `write:packages`, and a clean working tree. The image gets the workflow's
tags: `sha-<commit>`, `latest` on `main`, and `<version>` and `<major>.<minor>` on a `v*` tag.
Before pushing, it shows the tags and asks (`--yes` skips that).

Each job shows how long it took the last time: a bar while it runs, and afterwards how much
faster or slower it was (kept in `.actions/timings.json`). After a failed run, pick a failed step
and press Enter to read its log in `less` (or `$PAGER`), or press `r` to run the failed and skipped
jobs again. On a Mac, a notification with a sound says when a run of more than 20 seconds is done. Before e2e,
it checks that port 3100 is free, since another e2e run there would make this one fail.
`pnpm actions --help` lists every option.

For a quicker feedback loop, pass a test path to Vitest or Playwright:

```sh
pnpm exec vitest run packages/core/src/state/time.test.ts
pnpm exec playwright test e2e/game.spec.ts
```

Format only the files you changed with `pnpm exec prettier --write <files>`.
`pnpm docs:check` checks repository-local links, images and Markdown heading anchors in
tracked and new, unignored Markdown files, including HTML links and images. External URLs
are skipped so private links and third-party availability do not affect CI. Formatting is
covered separately by `pnpm format:check`. The checker's regression tests run with `pnpm test`.

See [troubleshooting](docs/troubleshooting.md) if setup or checks fail.

## Describe and share the work

A useful pull request explains the problem, the resulting behavior and how it was
validated. Include screenshots for visual changes when useful, and call out migration
steps or limitations. State which checks were not run and why.

For a bug report, include the commit or image tag, installation method, browser, session
and playback mode, reproduction steps, expected behavior and actual behavior. A demo
reproduction is especially helpful. Remove credentials and personal information from
logs, captures, URLs and screenshots before sharing them.

## Release a version

Versions bundle changes: regular pull requests only add to **Unreleased** in `CHANGELOG.md`
and leave version numbers alone. The maintainer decides when enough has collected for a
release, which then gets its own pull request.

1. Note user-visible changes under **Unreleased** in `CHANGELOG.md` as they land.
2. To release, rename that section to the version and date (semantic versioning), add an empty
   **Unreleased** above it, and set the same version in the `package.json` files of
   `packages/core`, `apps/server` and `apps/web`.
3. Once that is on `main` and its checks pass, tag it and publish the release:
   `git tag v<version> && git push origin v<version>`, then
   `gh release create v<version> --notes-file <the version's changelog section>`. The tag builds
   the Docker image tags `<version>` and `<major>.<minor>`. Without GitHub Actions, run
   `pnpm actions --ci --docker --push` with the tag checked out instead.
