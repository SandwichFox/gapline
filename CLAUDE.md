# Working on F1 Dash

## Pushing

Push finished work to `main` without asking, once the checks below pass:

1. Commit on the session's branch and push it.
2. Fast-forward `main` to it: `git push origin <branch>:main`. Never force-push `main`; if it has
   moved on, merge it into the branch first.
3. Check the CI and Docker image runs on `main` for that commit, and fix anything that fails.

## Checks

```sh
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build && pnpm e2e   # Playwright, against the built app
```

## Browser extension

`apps/extension` is built into per-browser zips by `pnpm build`. Raise its version in
`apps/extension/package.json` for each upload to addons.mozilla.org or the Chrome Web Store, which
refuse a version they already have (see `apps/extension/store`). Mozilla's signed Firefox builds go in `apps/extension/signed` (see its README): the
dashboard offers the signed `.xpi` only while it is exactly the current version's build, so after
any change to the extension it falls back to the unsigned zip until the new version is signed.
