# syntax=docker/dockerfile:1

# ---- build: compile the static bundle ---------------------------------------------------------
FROM node:26-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
# Empty by default: the bundle calls same-origin /api and /health, which nginx proxies below.
ARG VITE_API_BASE_URL=""
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN npm run build

# ---- runtime: static files + reverse proxy --------------------------------------------------
FROM nginx:1.29-alpine AS runtime

# Rendered by the image's entrypoint with envsubst (only defined variables are substituted,
# so nginx's own $uri / $host stay intact).
ENV BACKEND_URL=http://backend:8000
COPY docker/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -qO- http://127.0.0.1/healthz || exit 1
