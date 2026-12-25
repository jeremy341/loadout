# The LOADOUT site. Build context is the REPO ROOT: the app reads content/docs and the workspace shares one bun.lock.
#
#   docker build -f apps/landing/Dockerfile \
#     --build-arg NEXT_PUBLIC_LOADOUT_SITE_URL=https://loadout.example \
#     --build-arg LOADOUT_REVIEW_HOST=review.loadout.example .
#
# Secrets are never build arguments; they are set on the running container. See docs/development/ORCHARD.md.

FROM oven/bun:1.3.14 AS deps
WORKDIR /repo
# The migration engine is chosen at install time from the OpenSSL version found here, so it has to be findable.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json bun.lock ./
# A frozen install needs every workspace manifest, not only this app's.
COPY apps/landing/package.json apps/landing/
COPY apps/bot/package.json apps/bot/
RUN bun install --frozen-lockfile

# openssl and ca-certificates are for the Prisma migration engine.
FROM node:24-slim AS node-base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

# Next builds under Node, as the Vercel and Nest builds do.
FROM node-base AS build
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1 CHECKPOINT_DISABLE=1
COPY --from=deps /repo ./
COPY apps/landing apps/landing
COPY content/docs content/docs

# Values `next build` writes into the output. An argument that is not passed stays unset, which keeps the app's defaults;
# passing one as empty means "no link" (apps/landing/.env.example).
ARG NEXT_PUBLIC_LOADOUT_SITE_URL
ARG NEXT_PUBLIC_LOADOUT_JOIN_URL
ARG NEXT_PUBLIC_LOADOUT_LOGIN_URL
ARG NEXT_PUBLIC_LOADOUT_COMMUNITY_URL
ARG NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW
ARG LOADOUT_REVIEW_HOST
ARG LOADOUT_ALLOW_INDEXING

RUN test -n "$NEXT_PUBLIC_LOADOUT_SITE_URL" || { echo "Pass --build-arg NEXT_PUBLIC_LOADOUT_SITE_URL"; exit 1; }
RUN test -n "$LOADOUT_REVIEW_HOST" || { echo "Pass --build-arg LOADOUT_REVIEW_HOST"; exit 1; }
RUN cd apps/landing \
  && node node_modules/prisma/build/index.js generate \
  && LOADOUT_STANDALONE=1 node node_modules/next/dist/bin/next build \
  && node scripts/container-assemble.mjs /out

FROM node-base AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    CHECKPOINT_DISABLE=1 \
    PRISMA_HIDE_UPDATE_MESSAGE=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    LOADOUT_UPLOAD_DIR=/data/uploads

# npm, corepack and yarn are not used at run time.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* \
    /usr/local/bin/yarn /usr/local/bin/yarnpkg \
  && mkdir -p /data/uploads && chown -R node:node /data

WORKDIR /app
# The traced server keeps the workspace layout: apps/landing/server.js beside a root node_modules.
COPY --from=build /repo/apps/landing/.next/standalone ./
COPY --from=build /repo/apps/landing/.next/static ./apps/landing/.next/static
COPY --from=build /repo/apps/landing/public ./apps/landing/public
# Read at request time: the public Docs, and the migration names the readiness check compares with the database.
COPY --from=build /repo/content/docs ./content/docs
COPY --from=build /repo/apps/landing/prisma/migrations ./apps/landing/prisma/migrations
COPY --from=build /repo/apps/landing/scripts/container-start.mjs /repo/apps/landing/scripts/container-env.mjs \
  /repo/apps/landing/scripts/container-cron.mjs /repo/apps/landing/scripts/orchard-cron-jobs.json ./apps/landing/scripts/
COPY --from=build /out/build-info.json ./apps/landing/
COPY --from=build /out/migrate ./migrate
# Next writes its cache here; the rest of the app stays owned by root and read-only to the server.
RUN mkdir -p apps/landing/.next/cache && chown node:node apps/landing/.next/cache

WORKDIR /app/apps/landing
USER 1000:1000
EXPOSE 3000
CMD ["node", "scripts/container-start.mjs"]
