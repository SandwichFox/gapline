# F1 TV token

[Back to README](../README.md#guides)

|                              | Without a token                                    | With an F1 TV token (Access is enough)         |
| ---------------------------- | -------------------------------------------------- | ---------------------------------------------- |
| Live timing                  | Everything except the four below                   | Everything                                     |
| Live car positions           | –                                                  | ✓                                              |
| Live telemetry               | –                                                  | ✓                                              |
| Live pit stop times          | –                                                  | ✓                                              |
| Live championship prediction | –                                                  | ✓                                              |
| Replays                      | 2023 on, with positions and telemetry (via OpenF1) | 2018 on from F1's archive, team radio included |

An Access token has been confirmed to unlock live car data, positions, the championship prediction and the archive; Pro isn't required. Archive replays download in well under a minute per session.

1. Log in at formula1.com with your F1 TV account.
2. Open the browser's developer tools → Application/Storage → Cookies → `https://www.formula1.com`.
3. Copy the value of the `login-session` cookie.
4. Set it as `F1TV_TOKEN`, or paste it on the Settings page (requires `ADMIN_TOKEN`). You can paste the whole cookie value; the server extracts the token from it.

F1 only issues a new token when you sign in on formula1.com: browsing there keeps the one you have. To renew, sign out and sign in again, then hand the new token over in one of these ways (both need `ADMIN_TOKEN`).

**Automatically, with the browser extension** (Chrome, Edge, Brave and Firefox on a computer): it watches formula1.com's login cookie and sends each new token to your dashboard, and its icon gets a red “!” when the dashboard's token runs out within a day.

1. On the Settings page, under **F1 TV token**, pick your browser.
2. Chrome, Edge or Brave: **Add to Chrome** opens it on the [Chrome Web Store](https://chromewebstore.google.com/detail/f1-dash-token/lnedmafcoiemelkmjdplhbppfefhkdcn); click **Add to Chrome** there (Edge first asks to allow extensions from other stores). For Developer mode instead: unzip the download, open `chrome://extensions` (`edge://extensions`), turn on **Developer mode**, click **Load unpacked** and choose the unzipped folder.
3. Firefox (140 or newer): **Add to Firefox** installs Mozilla's signed build; confirm with **Continue to Installation** and **Add**. Firefox notes that it sends authentication information: that's the token, to your dashboard. If Firefox won't install from the page (it may want HTTPS), save the file and use **Install Add-on From File** in `about:addons`.
4. Its settings open: enter the dashboard's address and the admin token, then **Connect**.

It never sees your F1 password: you sign in on F1's own page, and it reads only the `login-session` cookie there and sends the token in it to the address you entered, nowhere else. The source is in `apps/extension`.

<details>
<summary>Signing a new version for Firefox</summary>

Firefox only keeps extensions signed by Mozilla. Signed builds are in `apps/extension/signed`, and the dashboard offers the one matching the extension's version. To release extension changes, raise the version in `apps/extension/package.json` once for all changes since the last signed build and run `pnpm build`; until a signed build of the new version is in that folder, the Settings page offers the unsigned zip. To sign it (free): on [addons.mozilla.org](https://addons.mozilla.org/developers/), **Submit a New Add-on**, choose **On your own** and upload `apps/extension/dist/gapline-extension-firefox.zip`; for the source code it asks for, upload `gapline-extension-source.zip` from the same folder (also served at `/downloads/gapline-extension-source.zip`). Put the signed file it gives you into `apps/extension/signed` as `gapline-extension-firefox-<version>.xpi`.

</details>

<details>
<summary>Publishing it on the Chrome Web Store</summary>

Chrome installs extensions with one click only from the Chrome Web Store. Published there as an unlisted item, the Settings page offers **Add to Chrome** instead of the zip. [`apps/extension/store`](../apps/extension/store) has the steps, the listing's texts and images, and the privacy policy. Once it is published, its address goes into `apps/extension/package.json` as `chromeWebStore`.

</details>

**With one click, with a bookmark** (any browser, also on a phone): the Settings page offers an “Gapline: get token” bookmark.

- Drag it to your bookmarks bar, log in at www.formula1.com and click it there. It opens the dashboard's settings in a new tab and hands over the login cookie with `postMessage`, so the token never appears in a URL or the browser history. If an old login cookie lingers next to the new one, the newer token wins.
- If you tick “Remember the admin token”, the token is saved without further input. A token saved this way also replaces an older `F1TV_TOKEN` after a restart.

Tokens are valid for about four days. The Settings page shows when, and a notice appears two days before. Renew the token before a race weekend; with an expired token the server keeps running without car data and positions. The token is only ever sent to F1, never to browsers.
