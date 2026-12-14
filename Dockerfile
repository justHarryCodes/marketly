# syntax=docker/dockerfile:1
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# Used for one-off jobs: migrations, admin creation, seeding.
FROM deps AS tools
COPY . .
RUN mkdir -p .data && chown -R node:node .data
USER node
CMD ["npm", "run", "db:migrate"]

FROM deps AS build
COPY . .
ARG NEXT_PUBLIC_CURRENCY=USD
ENV NEXT_PUBLIC_CURRENCY=$NEXT_PUBLIC_CURRENCY NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /app/public ./public
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
RUN mkdir -p .data .next/cache && chown -R node:node .data .next/cache
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
