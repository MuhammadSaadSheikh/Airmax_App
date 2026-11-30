# AIRMAX admin web (Next.js standalone). Build context: ./admin
# AIRMAX_API_URL is checked at build time and read again at runtime.

FROM node:24-bookworm-slim AS build
WORKDIR /app
ARG AIRMAX_API_URL
ENV AIRMAX_API_URL=$AIRMAX_API_URL NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]
