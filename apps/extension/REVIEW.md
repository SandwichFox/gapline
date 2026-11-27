# Gapline token: building from source

The extension is written by hand in TypeScript (`apps/extension/src`, plus
`packages/core/src/protocol/token.ts`) and bundled with esbuild into one script for the background
and one for the popup and settings pages. Nothing is minified, and no third-party code is bundled:
esbuild is the only build tool, and `@types/chrome` only provides types.
The pages' typeface, Geologica (latin and latin-ext, variable), is in `static/fonts` as the
unchanged `.woff2` files of `@fontsource-variable/geologica` 5.3.0, under the SIL Open Font
License (`static/fonts/OFL.txt`).

## Requirements

- **Operating system:** any that runs Node.js 22: Linux, macOS or Windows. The published zips are
  built on Linux (x64).
- **Node.js 22.12 or newer** (built with 22.22.0), from <https://nodejs.org>. It comes with npm and
  corepack.
- **pnpm 10.28.0.** `corepack enable` provides exactly this version (it is set in `package.json`).
  Without corepack: `npm install -g pnpm@10.28.0`.
- esbuild 0.28.2 is installed by pnpm (its exact version is pinned in
  `apps/extension/package.json`).

## Building

In the folder this README is in:

```sh
corepack enable    # once, provides pnpm 10.28.0
pnpm install       # installs esbuild 0.28.2 and the types
pnpm build         # runs apps/extension/build.mjs
```

The Firefox build is then in `apps/extension/dist/firefox`: the same files as the uploaded zip,
which is also there, byte for byte, as `apps/extension/dist/gapline-extension-firefox.zip`. The
build script, `apps/extension/build.mjs`, bundles the two scripts, writes the manifest and zips the
result.

## What it does

It reads the `login-session` cookie on formula1.com (the user's own sign-in, which holds their
F1 TV token) and sends the token to the address of the user's own Gapline server, entered in its
settings with that server's admin token. It sends nothing anywhere else.

Optionally, the user saves their F1 TV email and password in its settings. When the server's token
runs out within a day, it then removes the old cookie, opens www.formula1.com in a background tab,
follows its Sign In link and fills in the form on F1's sign-in pages (id.formula1.com). A content
script on formula1.com's pages does that; it asks the background on each page and gets the email
and password only in that background tab, and does nothing anywhere else. The email and password go
only into those pages.

- `apps/extension/src/background.ts` watches the cookie and checks the dashboard every hour
- `apps/extension/src/sync.ts` picks the newest token and sends it to the dashboard
- `apps/extension/src/sign-in.ts` decides when to sign in and fills in F1's sign-in form
- `apps/extension/src/content.ts` is the content script on formula1.com's pages that runs it
- `apps/extension/src/page.ts` is the popup and the settings page
- `packages/core/src/protocol/token.ts` reads the token (a JWT) out of the cookie
- `apps/extension/static` has the manifest, HTML, CSS, fonts, icons and translations
