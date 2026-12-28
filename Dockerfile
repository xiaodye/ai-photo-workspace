# 单文件多目标构建：分别产出前端 Nitro SSR 镜像（web）与后端 FastAPI / ARQ 镜像（backend）。
# 默认使用海外官方源；国内环境可通过构建参数 BUILD_CN_MIRROR=1 与 UV_IMAGE=ghcr.1ms.run/astral-sh/uv:latest 切国内直连镜像源。
ARG UV_IMAGE=ghcr.io/astral-sh/uv:latest

FROM ${UV_IMAGE} AS uv-bin

FROM node:22-alpine AS client-build
ARG BUILD_CN_MIRROR=0
WORKDIR /build
RUN if [ "$BUILD_CN_MIRROR" = "1" ]; then \
      npm install --global --registry=https://registry.npmmirror.com pnpm@11.23.0 \
      && pnpm config set registry https://registry.npmmirror.com; \
    else \
      npm install --global pnpm@11.23.0; \
    fi
COPY client/package.json client/pnpm-lock.yaml ./
RUN --mount=type=cache,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile
COPY client/ ./
RUN pnpm run build

FROM node:22-alpine AS web
WORKDIR /app/client
ENV NODE_ENV=production HOST=0.0.0.0 PORT=7301
COPY --from=client-build /build/.output /app/client/.output
EXPOSE 7301
CMD ["node", ".output/server/index.mjs"]

FROM python:3.13-slim AS backend
ARG BUILD_CN_MIRROR=0
COPY --from=uv-bin /uv /usr/local/bin/uv

RUN if [ "$BUILD_CN_MIRROR" = "1" ]; then \
      sed -i 's|deb.debian.org|mirrors.aliyun.com|g' /etc/apt/sources.list.d/debian.sources 2>/dev/null || true; \
      sed -i 's|deb.debian.org|mirrors.aliyun.com|g' /etc/apt/sources.list 2>/dev/null || true; \
    fi \
    && apt-get update \
    && apt-get install -y --no-install-recommends fonts-wqy-microhei \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app/backend
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONPATH=/app/backend

COPY backend/pyproject.toml backend/uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    if [ "$BUILD_CN_MIRROR" = "1" ]; then \
      sed -i \
        -e 's|https://files.pythonhosted.org/packages|https://mirrors.aliyun.com/pypi/packages|g' \
        -e 's|https://pypi.org/simple|https://mirrors.aliyun.com/pypi/simple|g' \
        uv.lock; \
      echo "改写为国内源的 URL 行数: $(grep -c 'mirrors.aliyun.com' uv.lock)"; \
      UV_HTTP_TIMEOUT=300 UV_CONCURRENT_DOWNLOADS=16 uv sync --frozen --all-extras --no-dev; \
    else \
      uv sync --frozen --all-extras --no-dev; \
    fi

COPY backend/ ./

ENV PATH="/app/backend/.venv/bin:$PATH"
EXPOSE 7302
