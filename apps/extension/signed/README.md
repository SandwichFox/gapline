# Signed Firefox builds

Firefox only keeps extensions signed by Mozilla. Each version of the extension, once signed on
addons.mozilla.org (unlisted), goes here as `f1-dash-extension-firefox-<version>.xpi`. The build
offers it for download instead of the unsigned zip when it is exactly that version's build, so
Firefox installs it straight from the dashboard's settings. An older version's file can go.

To sign a new version: raise the version in `../package.json`, run `pnpm build`, upload
`dist/f1-dash-extension-firefox.zip` to addons.mozilla.org (On your own) with
`dist/f1-dash-extension-source.zip` as its source, and put the signed file you download here.
