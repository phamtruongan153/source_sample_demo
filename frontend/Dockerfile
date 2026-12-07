# Frontend image. Targets:
#   dev     - Vite dev server with HMR (compose.yml)
#   runtime - static build served by Nginx with SPA fallback (no secrets baked in)
ARG NODE_IMAGE=node:22-alpine
ARG NGINX_IMAGE=nginx:1.27-alpine

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH="/pnpm:$PATH" CI=true
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml* ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

FROM deps AS dev
COPY . .
EXPOSE 5173
CMD ["pnpm", "exec", "vite", "--host", "0.0.0.0", "--port", "5173"]

FROM deps AS build
COPY . .
# Only public, non-secret values may be passed as VITE_* build args.
ARG VITE_API_BASE_PATH=/api/v1
ENV VITE_API_BASE_PATH=${VITE_API_BASE_PATH}
RUN pnpm build

FROM ${NGINX_IMAGE} AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
