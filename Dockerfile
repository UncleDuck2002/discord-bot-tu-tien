# Stage 1: Build TypeScript & Prisma Client
FROM node:22-bookworm-slim AS builder

WORKDIR /app

RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

COPY prisma ./prisma
RUN npx prisma generate

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# Stage 2: Production runtime
FROM node:22-bookworm-slim AS runner

WORKDIR /app
ENV NODE_ENV=production

# Install OpenSSL for Prisma and Noto fonts so @napi-rs/canvas renders Vietnamese diacritics cleanly
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates fonts-noto-core \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/dist ./dist
COPY data/*.json ./data/

RUN mkdir -p /app/data/backups /app/logs

CMD ["sh", "-c", "if [ \"$DB_BACKEND\" = d1 ]; then exec node dist/index.js; fi; npx prisma migrate deploy && exec node dist/index.js"]
