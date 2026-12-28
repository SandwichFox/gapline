# Notifications and the app on your phone

[Back to README](../README.md#guides)

The dashboard can be installed as an app and send push notifications during live sessions. Browsers only allow both over **HTTPS** (or on `localhost`), so put the dashboard behind a reverse proxy with a certificate (Caddy, [Traefik](installation.md#behind-traefik), Nginx Proxy Manager) or a tunnel such as Tailscale or Cloudflare Tunnel.

1. Open the dashboard over HTTPS on the phone. On iPhone and iPad, add it to the home screen first (Share → Add to Home Screen) and open it from there; iOS only allows push for installed apps.
2. In Settings → Notifications, turn them on, pick what you want to hear about, and send a test.

Notifications wait for your broadcast delay (Broadcast sync), so they arrive with the TV picture, not before it. The server keeps its push keys and the subscriptions in `DATA_DIR/push`. Push services want a contact address: set `PUSH_SUBJECT` to a `mailto:` or `https:` URL of yours (it defaults to this project's page).

## Webhooks: Discord, Slack, Telegram, ntfy and JSON

The same alerts (and the reminders before sessions) can go to a chat or another service, so a whole group hears about the red flag without installing anything. Webhooks don't need HTTPS on the dashboard. In Settings → Notifications → Webhooks, add one, pick the service, what to post about, which drivers, the language (German or English) and a delay so the chat doesn't spoil the TV picture, then send a test.

- **Discord:** channel settings → Integrations → Webhooks → New webhook, and copy its URL. Messages arrive as embeds coloured by the flag or the team; they never ping anyone.
- **Slack:** an app with incoming webhooks for your workspace; paste the webhook URL.
- **Telegram:** create a bot with @BotFather, add it to the group or channel, and enter the bot token and the chat ID.
- **ntfy:** the topic URL, for example `https://ntfy.sh/your-topic` (a token for a protected topic can go in as `?auth=…`).
- **JSON:** any URL gets a POST with `kind`, `title`, `body`, `tag`, `session`, `cars` (three-letter codes), `data` (the raw values, such as the lap or the gap), `results`, `url` and `sentAt`, for Home Assistant, n8n or a script of your own.

With **The top ten at the chequered flag** on, the flag's message lists the classification. Anyone who can open the dashboard can add a webhook; the browser that added it keeps a key to change or delete it later. With the admin token set in Settings, you see and manage every webhook on the server, and the ones you add may also post to local addresses (such as Home Assistant on `http://192.168.…`); without it, webhooks only post over HTTPS to public addresses. The URLs work like passwords: the dashboard only ever shows them shortened, and the server keeps them in `DATA_DIR/push/webhooks.json`. Each webhook gets at most ten messages a minute.
