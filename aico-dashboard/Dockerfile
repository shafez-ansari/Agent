FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund

FROM node:20-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Backend URL baked into the static client bundle at build time.
ARG NEXT_PUBLIC_AICO_API=http://192.168.251.122:7001
ENV NEXT_PUBLIC_AICO_API=${NEXT_PUBLIC_AICO_API}
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001
ENV HOSTNAME=0.0.0.0
# Standalone output: server.js + minimal node_modules
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
RUN apk add --no-cache wget
USER node
EXPOSE 3001
HEALTHCHECK --interval=10s --timeout=3s --start-period=8s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/ || exit 1
CMD ["node", "server.js"]
