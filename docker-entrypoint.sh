#!/bin/sh
# Starts the server as the unprivileged `node` user. When the container starts as root, the data
# directory is handed to `node` first: Docker creates missing bind-mount folders owned by root.
set -e

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DATA_DIR"
  find "$DATA_DIR" ! -user node -exec chown node:node {} +
  exec setpriv --reuid=node --regid=node --init-groups "$@"
fi

exec "$@"
