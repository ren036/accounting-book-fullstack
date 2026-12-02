FROM node:24-bookworm-slim AS node-base
WORKDIR /app

FROM node-base AS api-build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY server/prisma ./prisma
COPY server/prisma.config.ts server/tsconfig.json ./
COPY server/src ./src
COPY src/domain /app/src/domain
COPY src/lib /app/src/lib
RUN npm run build

FROM api-build AS migration
USER node
CMD ["npm", "run", "db:deploy"]

FROM api-build AS api
RUN npm prune --omit=dev --no-fund --no-audit
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "dist/server/src/main.js"]

FROM node-base AS web-build
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY capacitor.config.ts vite.config.ts tsconfig.json index.html ./
COPY public ./public
COPY src ./src
RUN npm run build:cloud

FROM caddy:2-alpine AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=web-build /app/dist /srv
COPY deploy/app-update.html /srv/app-update.html
