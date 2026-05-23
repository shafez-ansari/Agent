FROM node:20-slim AS deps
WORKDIR /app
# better-sqlite3 needs build tooling unless prebuilt binary matches; node:20-slim
# (glibc) has prebuilts on Linux x64 → no compile step. Keep build-essential
# available as a fallback.
RUN apt-get update -qq && apt-get install -y --no-install-recommends \
    python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund

FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production
# wget for healthcheck. docker-cli + curl + jq + sqlite3 needed by the
# command center action templates (qa, deploy, rollback, list).
# The container needs access to /var/run/docker.sock (mounted at runtime)
# to drive `docker run/rm` from inside.
RUN apt-get update -qq && apt-get install -y --no-install-recommends \
    wget curl ca-certificates jq sqlite3 docker.io \
  && rm -rf /var/lib/apt/lists/*
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node", "src/server.js"]
