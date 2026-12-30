FROM node:24-bookworm-slim AS builder
WORKDIR /app
COPY package.json package-lock.json index.html vite.config.mjs ./
COPY src ./src
ARG KINE_IMAGE_MODE=demo
RUN npm ci --ignore-scripts --no-audit --no-fund && case "$KINE_IMAGE_MODE" in demo) VITE_API_URL=/api VITE_DEMO_MODE=1 npm run build ;; onboarding) VITE_API_URL=/api VITE_ONBOARDING_MODE=1 npm run build ;; *) exit 1 ;; esac
COPY backend/postgres/package.json backend/postgres/package-lock.json ./backend/postgres/
RUN cd backend/postgres && npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM postgres:16-bookworm
ARG KINE_IMAGE_MODE=demo
ENV KINE_IMAGE_MODE=$KINE_IMAGE_MODE
COPY --from=builder /usr/local/bin/node /usr/local/bin/node
RUN useradd --system --uid 10001 --no-create-home --shell /usr/sbin/nologin kineapp
WORKDIR /app
COPY --from=builder /app/build ./build
COPY --from=builder /app/backend/postgres/node_modules ./backend/postgres/node_modules
COPY backend/postgres ./backend/postgres
COPY qa/seed_private_demo.mjs ./qa/seed_private_demo.mjs
COPY ops/start-mobile-demo.sh /usr/local/bin/start-mobile-demo
COPY ops/backup-crypto.mjs ops/onboarding-recovery.sh /app/ops/
RUN chmod 755 /usr/local/bin/start-mobile-demo
ENV NODE_ENV=production NODE_OPTIONS=--max-old-space-size=192 PORT=8080
EXPOSE 8080
# PostgreSQL base image uses SIGINT; use a normal orchestrator shutdown signal.
STOPSIGNAL SIGTERM
ENTRYPOINT ["/usr/local/bin/start-mobile-demo"]
