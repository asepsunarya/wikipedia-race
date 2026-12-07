# Wiki Sprint: one Node process serves the static client and Socket.IO.
# Multi-stage: build everything with dev deps, ship only the server's runtime deps,
# the compiled server/shared code, the client build and the article pools.

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
RUN npm ci --no-audit --no-fund
COPY packages ./packages
RUN npm run build

FROM node:22-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
# Runtime deps of the server (fastify, socket.io, zod) only; the client is prebuilt.
RUN npm ci --omit=dev --no-audit --no-fund \
      --workspace @wiki-sprint/server --workspace @wiki-sprint/shared \
 && npm cache clean --force

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3001 \
    BASE_PATH=/ \
    DATABASE_PATH=/data/wiki-sprint.db
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/server/package.json packages/server/
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/packages/server/dist packages/server/dist
COPY packages/server/data packages/server/data
COPY --from=build /app/packages/client/dist packages/client/dist
# Accounts and game history live in one SQLite file. The image is replaced on every deploy, so
# the file sits in a volume: mount a persistent one at /data, or it starts empty each time.
# The directory is made and handed to `node` before VOLUME so a new volume takes that ownership.
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=4s --retries=3 \
  CMD node -e "const b=(process.env.BASE_PATH||'/').replace(/^\/*|\/*$/g,'');fetch('http://127.0.0.1:'+process.env.PORT+(b?'/'+b+'/':'/')+'health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "packages/server/dist/main.js"]
