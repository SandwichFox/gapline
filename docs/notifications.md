# Notifications and the app on your phone

[Back to README](../README.md#guides)

The dashboard can be installed as an app and send push notifications during live sessions. Browsers only allow both over **HTTPS** (or on `localhost`), so put the dashboard behind a reverse proxy with a certificate (Caddy, Traefik, Nginx Proxy Manager) or a tunnel such as Tailscale or Cloudflare Tunnel.

1. Open the dashboard over HTTPS on the phone. On iPhone and iPad, add it to the home screen first (Share → Add to Home Screen) and open it from there; iOS only allows push for installed apps.
2. In Settings → Notifications, turn them on, pick what you want to hear about, and send a test.

Notifications wait for your broadcast delay (Broadcast sync), so they arrive with the TV picture, not before it. The server keeps its push keys and the subscriptions in `DATA_DIR/push`. Push services want a contact address: set `PUSH_SUBJECT` to a `mailto:` or `https:` URL of yours (it defaults to this project's page).
