# syntax=docker/dockerfile:1.7
# Build context: the repo root.
# Multi-stage: install + build the workspace, then deploy just the api
# package via `pnpm deploy` so the runtime stage carries only what the
# api binary needs (its own dist + production node_modules of its deps).

FROM node:22-alpine AS deps
RUN apk add --no-cache libc6-compat
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
WORKDIR /repo
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY tsconfig.base.json tsconfig.json turbo.json biome.json ./
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile

FROM node:22-alpine AS build
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
WORKDIR /repo
COPY --from=deps /repo /repo
RUN pnpm --filter @orcs-to/api... build
RUN pnpm --filter @orcs-to/api deploy --prod /out

FROM node:22-alpine AS runtime
RUN apk add --no-cache wget
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001
COPY --from=build /out ./
EXPOSE 3001
CMD ["node", "dist/index.js"]
