# One image, twelve services: the SERVICE build arg selects the entrypoint.
FROM node:24-slim AS base
ENV NODE_ENV=production
WORKDIR /app

RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/kernel/package.json packages/kernel/
COPY services/gateway/package.json services/gateway/
COPY services/identity/package.json services/identity/
COPY services/employers/package.json services/employers/
COPY services/jobs/package.json services/jobs/
COPY services/search/package.json services/search/
COPY services/candidates/package.json services/candidates/
COPY services/ats/package.json services/ats/
COPY services/universities/package.json services/universities/
COPY services/career/package.json services/career/
COPY services/notifications/package.json services/notifications/
COPY services/billing/package.json services/billing/
COPY services/bus/package.json services/bus/
COPY services/referrals/package.json services/referrals/
COPY services/salaries/package.json services/salaries/
COPY services/config/package.json services/config/
RUN npm ci --omit=dev --ignore-scripts || npm install --omit=dev --ignore-scripts

COPY packages ./packages
COPY services ./services
COPY scripts ./scripts

RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
RUN useradd -r -u 10001 dexxa && mkdir -p /app/var/data /app/var/storage && chown -R dexxa:dexxa /app/var
USER dexxa

ARG SERVICE=gateway
ENV SERVICE=${SERVICE}
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["sh", "-c", "node services/$SERVICE/src/main.ts"]
