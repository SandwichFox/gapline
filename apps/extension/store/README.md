# Chrome Web Store

Published (unlisted) at
<https://chromewebstore.google.com/detail/f1-dash-token/lnedmafcoiemelkmjdplhbppfefhkdcn>; its
address is `chromeWebStore` in `../package.json`.

Chrome installs extensions with one click only from the Chrome Web Store; one from anywhere else it
blocks, or keeps only in Developer mode. Published there as an **unlisted** item (only people with
the link find it), the dashboard's settings link to it with **Add to Chrome**. Edge installs it from
there too (it asks to allow extensions from other stores first), and so does Brave.

Everything the listing asks for is in this folder:

- [`listing.md`](listing.md): the texts, the reasons for each permission and the answers about data.
- [`PRIVACY.md`](PRIVACY.md): the privacy policy. The store wants it at a public address; this
  repository is private, so put it somewhere public (a GitHub gist, say) and give that address.
- `screenshot-popup.jpg`, `screenshot-settings.jpg` (1280×800) and `promo-small.jpg` (440×280),
  made by `node apps/extension/store/images.mjs` after `pnpm build`. The store icon is
  `../static/icons/128.png`.

## Publishing it

1. Register at the [Chrome Web Store developer dashboard](https://chrome.google.com/webstore/devconsole)
   (a one-time fee of US$5; it asks for 2-step verification on the Google account). Say that you
   are not a trader, unless you sell things.
2. `pnpm build`, then **New item** and upload `apps/extension/dist/f1-dash-extension-chrome.zip`.
3. **Store listing:** fill it in from `listing.md`, with the images from this folder.
4. **Privacy:** the single purpose, the permission reasons and the data answers from `listing.md`,
   and the privacy policy's public address.
5. **Distribution:** visibility **Unlisted**, all regions.
6. **Submit for review.** Reviews take from a day to a few weeks.
7. Once it is published, put its address into `apps/extension/package.json` as
   `"chromeWebStore": "https://chromewebstore.google.com/detail/…"` and build: the settings then
   offer **Add to Chrome** with the zip as the other way.

## A new version

Raise the version in `apps/extension/package.json` (the store, like addons.mozilla.org, refuses a
version it already has), `pnpm build`, and upload the new zip under **Package** in the item's page.
Chrome updates installed copies by itself once the store has approved it.
