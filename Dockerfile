# syntax=docker/dockerfile:1

# --- build: install the workspace and build the extension, web + server ---
# Runs on the build machine's platform: its output is plain JavaScript, the same for every target.
FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY apps/extension/package.json apps/extension/
COPY packages/core/package.json packages/core/
RUN pnpm install --frozen-lockfile
COPY . .
# The build's git branch and commit, shown on the About page (the image has no .git).
ARG GAPLINE_BRANCH=""
ARG GAPLINE_COMMIT=""
RUN pnpm build

# --- radio: speech recognition for team radio, native code for the target platform ---
# Runs on the build machine and fetches the target's binaries, so nothing is emulated. Build with
# --build-arg WITH_RADIO=false for an image without it (about 45 MB smaller).
FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS radio
ARG TARGETARCH
ARG WITH_RADIO=true
WORKDIR /radio-ml
COPY apps/server/radio-ml/package.json apps/server/radio-ml/package-lock.json apps/server/radio-ml/prune.mjs ./
RUN mkdir -p node_modules && \
    arch=$(case "$TARGETARCH" in amd64) echo x64 ;; arm64) echo arm64 ;; esac) && \
    if [ "$WITH_RADIO" = "true" ] && [ -n "$arch" ]; then \
      npm ci --omit=dev --ignore-scripts --no-audit --no-fund --os=linux --cpu="$arch" --libc=glibc && \
      node prune.mjs node_modules "$arch"; \
    fi

# --- runtime: the bundled server, the static web app and the speech packages ---
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/data \
    WEB_DIST=/app/web
WORKDIR /app
COPY --from=build /app/apps/server/dist ./server
COPY --from=build /app/apps/web/dist ./web
COPY --from=radio /radio-ml/package.json ./radio-ml/
COPY --from=radio /radio-ml/node_modules ./radio-ml/node_modules
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/
RUN mkdir -p /data && chown node:node /data
VOLUME ["/data"]
EXPOSE 3000 20777/udp
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# The entrypoint fixes the data directory's owner, then runs the server as `node`.
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server/index.js"]
