# Build context: repository root (.)
FROM node:20-alpine AS builder

WORKDIR /app

ARG NEXT_PUBLIC_API_URL=http://localhost:8000
ARG NEXT_PUBLIC_WS_URL=ws://localhost:8000
ARG NEXT_PUBLIC_DEMO_MODE=true

ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    NEXT_PUBLIC_WS_URL=${NEXT_PUBLIC_WS_URL} \
    NEXT_PUBLIC_DEMO_MODE=${NEXT_PUBLIC_DEMO_MODE}

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/web ./apps/web
COPY apps/mobile/package.json ./apps/mobile/package.json

RUN npm ci --workspace=@rescuenet/web --workspace=@rescuenet/shared-types --workspace=@rescuenet/validation --workspace=@rescuenet/api-client --workspace=@rescuenet/design-tokens --include-workspace-root
RUN npm run build --workspace=@rescuenet/web

FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/web ./apps/web

EXPOSE 3000

CMD ["sh", "-c", "npm run start --workspace=@rescuenet/web -- -p ${PORT:-3000}"]
