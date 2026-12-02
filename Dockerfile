# syntax=docker/dockerfile:1.7
# Inkbloom (Astro static blog) -> nginx, multi-stage build.
# Upstream repo ships no Dockerfile; this one is maintained in this fork.
#
# Site configuration and posts live in ./content at the repo root and are read
# through the theme's official CONTENT_DIR mechanism: content:sync compiles
# content/config/*.yaml into src/user/user-config.ts and deep-merges it over the
# theme defaults, so pulling upstream never conflicts with your own setup.

FROM node:26-bookworm-slim AS build

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV CI=1

# Node 26 no longer bundles corepack, so install pnpm from npm.
# Version matches package.json -> "packageManager": "pnpm@11.28.2"
RUN npm install -g pnpm@11.28.2 \
 && pnpm --version \
 && node --version

WORKDIR /app

# Dependency manifests first, for layer cache reuse
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./

# preinstall runs only-allow pnpm, so pnpm is mandatory here
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile

# Rest of the source tree (includes ./content)
COPY . .

# Guard: keep the theme's own demo content if ./content is absent or empty, so a
# fresh fork still builds instead of producing an empty site.
RUN set -eux; \
    if [ -d content ] && [ -n "$(ls -A content 2>/dev/null || true)" ]; then \
      echo "--- using in-repo content/"; \
    else \
      echo "--- no content/ found, using theme demo content"; \
      rm -rf content; mkdir -p content; \
    fi; \
    ls -1 content

# Point the theme's content-separation loader at the in-repo content directory.
# When content/ is empty the loader finds nothing and the theme defaults apply.
ENV CONTENT_DIR=/app/content

# Build: content sync -> astro build -> pagefind index -> font budget check
RUN pnpm build

FROM nginx:1.27-alpine AS runtime

RUN rm -rf /usr/share/nginx/html/* \
 && apk add --no-cache curl

COPY --from=build /app/dist/ /usr/share/nginx/html/

# Container nginx serves static files only; TLS terminates on the host nginx
COPY docker/nginx-container.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsS http://127.0.0.1/healthz || exit 1
