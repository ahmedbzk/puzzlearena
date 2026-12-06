# PuzzleArena web: builds the Angular app, then Caddy serves it and forwards
# /api and /socket.io to the API container (one address for everything).
FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx ng build --configuration production

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist/puzzlearena/browser /srv
