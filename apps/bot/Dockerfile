# The LOADOUT Slack bot. Build context is the REPO ROOT, because the workspace shares one bun.lock.
#
#   docker build -f apps/bot/Dockerfile .
#
# Bun runs the TypeScript as it is, so there is no build step. Every setting is an environment variable on the running container
# (apps/bot/README.md); the bot checks them at start and exits with one line per problem. It applies no migrations: the site does.

FROM oven/bun:1.3.14 AS deps
WORKDIR /repo
COPY package.json bun.lock ./
# A frozen install needs every workspace manifest, not only this app's.
COPY apps/landing/package.json apps/landing/
COPY apps/bot/package.json apps/bot/
RUN bun install --frozen-lockfile --production --filter @loadout/bot

FROM oven/bun:1.3.14-slim AS runtime
ENV NODE_ENV=production PORT=3000
WORKDIR /app
# Bun's isolated layout: the packages sit in the root store and apps/bot/node_modules links into it.
COPY --from=deps /repo/node_modules ./node_modules
COPY --from=deps /repo/apps/bot/node_modules ./apps/bot/node_modules
COPY apps/bot/package.json apps/bot/tsconfig.json ./apps/bot/
COPY apps/bot/src ./apps/bot/src

WORKDIR /app/apps/bot
USER 1000:1000
# GET /health, answered once the bot is connected to Slack.
EXPOSE 3000
CMD ["bun", "src/index.ts"]
