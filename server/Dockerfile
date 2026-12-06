# PuzzleArena API (NestJS + Socket.IO + Prisma). Built on the server itself, so the
# Prisma engine matches the machine (Oracle Ampere = ARM64).
FROM node:20-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npx prisma generate && npm run build

ENV NODE_ENV=production
EXPOSE 3000
# Apply new migrations, then start. (The prisma CLI is a dev dependency, so it is kept.)
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main"]
