# Chrome Web Store listing

## Store listing

**Name** (from the extension): Gapline token

**Summary** (from the extension): Sends your F1 TV token to your Gapline whenever you sign in on
formula1.com.

**Category:** Productivity › Tools

**Language:** English (German as a second language, with the German texts below)

**Description:**

> For people who run their own Gapline, the self-hosted dashboard for Formula 1 live timing.
>
> Gapline needs your F1 TV token to show live car positions on the track map and car telemetry. F1
> only issues a token when you sign in on formula1.com, and it runs out after a few days. This
> extension hands each new one to your dashboard by itself:
>
> • Whenever you sign in on formula1.com, it sends the new token to your dashboard.
> • Its icon shows a red “!” when your dashboard's token runs out within a day, so you know when to
> sign in again.
> • The popup shows how long the dashboard's token and the one in your browser are valid.
> • Optional: save your F1 TV email and password, and it signs in on formula1.com by itself when a
> new token is due.
>
> Setting it up: in its settings, enter your dashboard's address and its admin token (ADMIN_TOKEN on
> your server), then Connect. Your dashboard's Settings page, under F1 TV token, has the address to
> copy.
>
> Private by design: it reads only formula1.com's login-session cookie and sends the token in it to
> the address you entered, nowhere else. It sees your F1 password only if you save it for signing
> in by itself, and then types it only into F1's own sign-in page. It has no analytics.

**German description:**

> Für alle, die ihr eigenes Gapline betreiben, das selbst gehostete Dashboard für das Live-Timing
> der Formel 1.
>
> Gapline braucht dein F1-TV-Token, um die Autos live auf der Streckenkarte zu zeigen und ihre
> Telemetrie. F1 stellt ein Token nur aus, wenn du dich auf formula1.com anmeldest, und es läuft
> nach ein paar Tagen ab. Diese Erweiterung gibt jedes neue von selbst an dein Dashboard weiter:
>
> • Sobald du dich auf formula1.com anmeldest, schickt sie das neue Token an dein Dashboard.
> • Ihr Symbol zeigt ein rotes „!“, wenn das Token deines Dashboards innerhalb eines Tages abläuft:
> Zeit, dich neu anzumelden.
> • Das Pop-up zeigt, wie lange das Token des Dashboards und das in deinem Browser gültig sind.
> • Auf Wunsch: Speichere deine F1-TV-E-Mail und dein Passwort, dann meldet sie sich selbst auf
> formula1.com an, wenn ein neues Token fällig ist.
>
> Einrichten: In ihren Einstellungen die Adresse deines Dashboards und sein Admin-Token (ADMIN_TOKEN
> auf deinem Server) eintragen, dann Verbinden. Die Adresse zum Kopieren steht auf der Seite
> Einstellungen deines Dashboards unter F1-TV-Token.
>
> Privat: Sie liest nur das login-session-Cookie von formula1.com und schickt das Token darin an
> die Adresse, die du eingetragen hast, sonst nirgendwohin. Dein F1-Passwort sieht sie nur, wenn du
> es zum Selbst-Anmelden speicherst, und trägt es dann nur in F1s eigene Anmeldeseite ein. Sie zählt
> nichts mit.

**Images:** store icon `../static/icons/128.png`; screenshots `screenshot-popup.jpg` and
`screenshot-settings.jpg`; small promo tile `promo-small.jpg`.

## Privacy practices

**Single purpose:** Hands the user's F1 TV token from their sign-in on formula1.com to the user's own
Gapline server, so that it can show Formula 1 live timing with car positions.

**Permission justifications:**

- **cookies:** reads formula1.com's login-session cookie, the user's own sign-in, which holds the
  F1 TV token, and notices when it changes, i.e. when the user signs in again.
- **storage:** keeps the address of the user's dashboard, its admin token, when the token was last
  sent and, if the user saves them for signing in by itself, their F1 TV email and password.
- **scripting:** only when the user saved their F1 TV email and password: fills them into F1's own
  sign-in pages (id.formula1.com, reached from formula1.com's Sign In link), in a background tab, when the dashboard needs a new token.
- **alarms:** checks once an hour how long the dashboard's token is still valid, to show on the
  icon when it is time to sign in again.
- **Host permission `https://*.formula1.com/*`:** needed to read the login-session cookie on
  formula1.com and, when the user chose it, to fill in F1's sign-in page there.
- **Host permissions `http://localhost/*` and `http://127.0.0.1/*`:** the user's dashboard often
  runs on the same computer; the token is sent there.
- **Optional host permissions `http://*/*`, `https://*/*`:** the dashboard can run at any address
  (it is the user's own server). At setup the extension asks for the one address the user enters,
  and only that one, to send the token there.

**Remote code:** No, I am not using remote code. All scripts are in the package.

**Data usage:** collects **Authentication information** (the F1 TV token). Check all three
statements: not sold or transferred to third parties except for the approved use, not used for
purposes unrelated to the single purpose, not used to determine creditworthiness or for lending.

**Privacy policy:** the public address of `PRIVACY.md`.
