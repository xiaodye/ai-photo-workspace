# 单文件多目标构建：分别产出前端 Nitro SSR 镜像（web）与后端 FastAPI / ARQ 镜像（backend）。
FROM node:22-alpine AS client-build
WORKDIR /build
RUN npm install --global pnpm@11.23.0
COPY client/package.json client/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY client/ ./
RUN pnpm run build

FROM node:22-alpine AS web
WORKDIR /app/client
ENV NODE_ENV=production HOST=0.0.0.0 PORT=7301
COPY --from=client-build /build/.output /app/client/.output
EXPOSE 7301
CMD ["node", ".output/server/index.mjs"]

FROM python:3.13-slim AS backend
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

RUN apt-get update \
    && apt-get install -y --no-install-recommends fonts-wqy-microhei \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app/backend
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONPATH=/app/backend

COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --all-extras --no-dev

COPY backend/ ./

ENV PATH="/app/backend/.venv/bin:$PATH"
EXPOSE 7302
