#!/usr/bin/env bash
set -euo pipefail

# macOS 上 docker / brew 位于 /usr/local/bin 或 /opt/homebrew/bin，非登录 SSH shell 可能不含它们
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
EXPECTED_SHA="${1:-}"
BASE_URL="${BASE_URL:-http://127.0.0.1:7302}"
HEALTH_URL="${BASE_URL}/api/health"
WEB_URL="${BASE_URL}/"

cd "${REPO_DIR}"

# macOS 非交互 SSH 会话下，Docker 配置里的 credsStore=osxkeychain 在拉取公开镜像时会触发钥匙串锁定报错。
# 若调用方未显式指定 DOCKER_CONFIG，则构造临时目录：保留 currentContext/contexts/buildx 等配置，仅移除 credsStore。
TMP_DOCKER_CONFIG=""
cleanup_docker_config() {
  if [ -n "${TMP_DOCKER_CONFIG}" ] && [ -d "${TMP_DOCKER_CONFIG}" ]; then
    rm -rf "${TMP_DOCKER_CONFIG}"
  fi
}
trap cleanup_docker_config EXIT

if [ -z "${DOCKER_CONFIG:-}" ] && [ -f "${HOME}/.docker/config.json" ] && grep -q '"credsStore"[[:space:]]*:[[:space:]]*"osxkeychain"' "${HOME}/.docker/config.json"; then
  TMP_DOCKER_CONFIG="$(mktemp -d)"
  python3 - "${HOME}/.docker/config.json" "${TMP_DOCKER_CONFIG}/config.json" <<'PY'
import json, pathlib, sys
src, dst = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
cfg = json.loads(src.read_text())
cfg.pop("credsStore", None)
cfg.pop("credHelpers", None)
auths = cfg.get("auths") if isinstance(cfg.get("auths"), dict) else {}
for registry in ("https://index.docker.io/v1/", "ghcr.io", "ghcr.1ms.run", "docker.1ms.run"):
    auths.setdefault(registry, {})
cfg["auths"] = auths
dst.write_text(json.dumps(cfg, indent=2))
PY
  for subdir in contexts buildx cli-plugins; do
    if [ -e "${HOME}/.docker/${subdir}" ]; then
      ln -s "${HOME}/.docker/${subdir}" "${TMP_DOCKER_CONFIG}/${subdir}"
    fi
  done
  export DOCKER_CONFIG="${TMP_DOCKER_CONFIG}"
fi

if [ ! -f ".env" ]; then
  echo "::error::部署目录缺少 .env 文件：${REPO_DIR}/.env"
  echo "请参考 docs/deploy-mac-mini.md 从 .env.example 准备生产 .env 后重试。"
  exit 1
fi

key="$(sed -n 's/^CREDENTIAL_ENCRYPTION_KEY=//p' .env | head -1 | tr -d '[:space:]')"
if [ -z "${key}" ]; then
  echo "::error::.env 缺少 CREDENTIAL_ENCRYPTION_KEY，用户将无法保存自己的模型 Key"
  echo "生成命令：python3 -c \"import base64,secrets; print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())\""
  echo "写入 .env 并做好备份后重新执行部署。"
  exit 1
fi

if grep -qE '^ALLOW_PLATFORM_KEY_FALLBACK=(true|1|yes)$' .env; then
  echo "::warning::ALLOW_PLATFORM_KEY_FALLBACK 已开启：未配置 Key 的访客会消耗平台额度"
fi

CURRENT_SHA="$(git rev-parse HEAD 2>/dev/null || echo 'unknown')"
echo "==> Deploying ai-photo-workspace @ ${CURRENT_SHA}"
if [ -n "${EXPECTED_SHA}" ] && [ "${CURRENT_SHA}" != "${EXPECTED_SHA}" ]; then
  echo "WARNING: Checked-out HEAD (${CURRENT_SHA}) differs from triggering SHA (${EXPECTED_SHA})"
fi

echo "==> Building and restarting containers (gateway / web / app / worker)"
docker compose --profile deploy up -d --build --remove-orphans

echo "==> Running database migrations"
docker compose --profile deploy exec -T app alembic upgrade head

echo "==> Waiting for ${HEALTH_URL} and ${WEB_URL} to report healthy..."
for i in $(seq 1 30); do
  if RESP="$(curl -fsS --connect-timeout 3 --max-time 5 "${HEALTH_URL}" 2>/dev/null)"; then
    if printf '%s' "${RESP}" | grep -q '"api"[[:space:]]*:[[:space:]]*"ok"' \
      && printf '%s' "${RESP}" | grep -q '"database"[[:space:]]*:[[:space:]]*"ok"' \
      && printf '%s' "${RESP}" | grep -q '"storage"[[:space:]]*:[[:space:]]*"ok"'; then
      WEB_OUT="$(curl -sS --connect-timeout 3 --max-time 5 -w '\n%{http_code}' "${WEB_URL}" 2>/dev/null || true)"
      WEB_CODE="${WEB_OUT##*$'\n'}"
      WEB_HTML="${WEB_OUT%$'\n'*}"
      if [ "${WEB_CODE}" = "200" ] && printf '%s' "${WEB_HTML}" | grep -qi '<html'; then
        echo "==> Service healthy after $((i * 2))s:"
        echo "${RESP}"
        exit 0
      fi
    fi
  fi
  sleep 2
done

echo "::error::ai-photo-workspace failed health check after 60s"
docker compose --profile deploy ps -a || true
docker compose --profile deploy logs --tail=60 gateway web app || true
exit 1
