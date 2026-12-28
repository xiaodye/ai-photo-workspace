# 部署到 Mac Mini（GitHub Actions + Tailscale）

本文记录生产环境的部署方式：代码合并到 `main` 后，由 GitHub Actions 通过 Tailscale 直连家里的 Mac Mini，在服务端直接 `git pull` 并执行 `scripts/deploy-mac-mini.sh` 完成构建、迁移与验收。

不依赖 self-hosted runner，因此**仓库即使公开也是安全的**：外部 PR 的代码永远不会在你的机器上执行。

> 注意：线上对外公网访问（站点 HTTP 与 S3 域名）仍由既有的反向代理 / Cloudflare Tunnel 指向本机 `127.0.0.1:7302` 与 `127.0.0.1:7313`；Tailscale 仅用于运维与 CI/CD 的私网 SSH 通道。

## 架构

```text
PR ──push──▶ GitHub 托管 runner
             └─ ci.yml：后端 ruff、前端 lint + build、Compose 配置校验（不接触你的机器）

合并到 main ──▶ GitHub 托管 runner
             └─ deploy.yml（不重跑 CI，直接部署）
                  ├─ 校验必需 Secrets
                  ├─ tailscale/github-action@v3（OAuth + tag:ci 接入私网）
                  └─ SSH 登录 Mac Mini（~/apps/ai-photo-workspace）
                        ├─ git fetch origin main && git checkout main && git pull --ff-only origin main
                        └─ bash scripts/deploy-mac-mini.sh <SHA>
                              ├─ 校验 .env 与 CREDENTIAL_ENCRYPTION_KEY
                              ├─ docker compose --profile deploy up -d --build --remove-orphans
                              ├─ alembic upgrade head
                              └─ 验收 127.0.0.1:7302/api/health（全 ok）与首页 / 返回 200
```

## 前置条件

在 Mac Mini 上已经具备：

- OrbStack / Docker（`docker` 在 `/usr/local/bin` 或 `/opt/homebrew/bin`），Docker Hub 建议配置国内镜像加速（例如 `https://docker.1ms.run`）
- Tailscale 常驻运行，且 Mac Mini 已加入你的 Tailnet（并开启远程登录 `sshd`）
- Mac Mini 可通过 SSH 拉取 GitHub 仓库（例如在 `~/.ssh/config` 中将 `github.com` 指向 `ssh.github.com:443` 并按需走本机代理）
- 部署目录 `~/apps/ai-photo-workspace`（Git 远端使用 `git@github.com:<owner>/ai-photo-workspace.git`），**服务器本地只需维护 `.env` 一个文件**：

```bash
cd ~/apps/ai-photo-workspace
cp .env.example .env
chmod 600 .env
```

确认 `.env` 中以下关键项：

| 变量 | 说明 |
| --- | --- |
| `APP_ENV` / `IMAGE_PROVIDER` | 公网部署设为 `APP_ENV=production`、`IMAGE_PROVIDER=dashscope` |
| `S3_PUBLIC_ENDPOINT` | **对外访问对象存储的域名**。留空会回退 `http://localhost:7313`，外网图片打不开；换域名只需改这一行 |
| `JWT_SECRET` | 登录态签名密钥，生产环境必须替换为随机值 |
| `CREDENTIAL_ENCRYPTION_KEY` | 用户模型 Key 的加密主密钥（Fernet 32 字节 urlsafe base64）。**必须长期稳定并单独备份**；换值后所有已保存的用户 Key 都无法解密，API 与 Worker 必须一致 |
| `ALLOW_PLATFORM_KEY_FALLBACK` | 是否允许未配置 Key 的访客使用平台额度，**公网部署保持 `false`** |
| `BUILD_CN_MIRROR` | 设为 `1` 时，构建期自动将 npm/pnpm 切至 `registry.npmmirror.com`，Debian `apt` 与镜像内 `uv.lock` 下载地址切至 `mirrors.aliyun.com`（仓库默认 `0`，海外环境无需设置） |
| `UV_IMAGE` | 设为 `ghcr.1ms.run/astral-sh/uv:latest` 时，从国内镜像拉取 `uv` 二进制（Docker `registry-mirrors` 不覆盖 `ghcr.io`）；配合 `BUILD_CN_MIRROR=1` 可避免依赖构建消耗代理流量 |

生成随机密钥命令示例：

```bash
python3 -c "import secrets; print('JWT_SECRET=' + secrets.token_hex(32))"
python3 -c "import base64,secrets; print('CREDENTIAL_ENCRYPTION_KEY=' + base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())"
```

> 端口安全与镜像共享已内置在主 `docker-compose.yml` 中：所有宿主端口默认绑定到 `127.0.0.1`，且 `app` 与 `worker` 共用同一后端镜像 `ai-retouch-agent-backend:latest`，无需在 Mac Mini 上额外维护 `docker-compose.override.yml` 或 `Dockerfile.local`。

## 一次性配置（GitHub Secrets）

### 1. Tailscale OAuth Client

在 Tailscale 管理台 → Settings → **OAuth clients** 创建带 `devices:core` 写权限、限定标签 `tag:ci` 的 OAuth 客户端（ACL 中允许 `tag:ci` 访问 Mac Mini 的 22 端口），记录 Client ID 与 Client Secret。

### 2. 部署专用 SSH 密钥

在本地开发机生成（或复用同套部署密钥）：

```bash
ssh-keygen -t ed25519 -N "" -C "github-actions-deploy@mac-mini" -f ~/.ssh/deploy_macmini
cat ~/.ssh/deploy_macmini.pub | ssh <MAC_MINI_USER>@<MAC_MINI_TAILSCALE_IP> 'mkdir -p ~/.ssh && chmod 700 ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys'
```

### 3. 配置 GitHub Secrets

仓库 → Settings → Secrets and variables → Actions：

| Secret | 必填 | 说明 |
| --- | --- | --- |
| `TS_OAUTH_CLIENT_ID` | 是 | Tailscale OAuth Client ID |
| `TS_OAUTH_SECRET` | 是 | Tailscale OAuth Client Secret |
| `MAC_MINI_HOST` | 是 | Mac Mini 的 Tailscale IP 或 MagicDNS 主机名（如 `100.x.x.x`） |
| `MAC_MINI_USER` | 是 | Mac Mini SSH 登录用户名 |
| `MAC_MINI_SSH_KEY` | 是 | 部署专用 Ed25519 私钥完整内容 |
| `MAC_MINI_SSH_KNOWN_HOSTS` | 否 | Mac Mini 的 `known_hosts` 记录；留空时工作流会在 Tailscale 私网内通过 `ssh-keyscan` 获取 ed25519 指纹 |
| `MAC_MINI_DEPLOY_DIR` | 否 | Mac Mini 上的部署目录；留空默认相对家目录 `apps/ai-photo-workspace` |

## 工作流与手动触发

### `ci.yml`

- 触发：`pull_request`、`workflow_dispatch`
- 后端：`astral-sh/ruff-action` 检查 `backend/`
- 前端：`pnpm install --frozen-lockfile` + `pnpm lint` + `pnpm build`
- 编排：`docker compose --profile deploy config --quiet`

### `deploy.yml`

- 触发：`push` 到 `main`、`workflow_dispatch`
- 不重跑 CI，保留 `github.repository_owner == 'xiaodye'` 仓库所有者守卫与 `deploy-mac-mini` 并发串行锁
- 通过 Tailscale 连接 Mac Mini，在部署目录拉取 `main`（`--ff-only`）并调用 `scripts/deploy-mac-mini.sh`

### 本地经 Tailscale 手动触发部署

除了 GitHub Actions 的 `workflow_dispatch`，也可以直接从已接入 Tailscale 的本机一键触发同一套部署脚本：

```bash
ssh <MAC_MINI_USER>@<MAC_MINI_TAILSCALE_IP> 'export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"; cd ~/apps/ai-photo-workspace && git fetch origin main && git checkout main && git pull --ff-only origin main && bash scripts/deploy-mac-mini.sh'
```

## 故障排查

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `Missing required deployment secrets` | 仓库未补齐必需 Secrets | 在仓库 Settings 中按上表配置 5 个必填 Secret |
| Tailscale 连接或 SSH 超时 | Mac Mini 离线、Tailscale 未登录或 ACL 未放行 `tag:ci` 到 22 端口 | 检查 Mac Mini 的 Tailscale 状态与 ACL 规则 |
| `git pull --ff-only` 失败 | Mac Mini 部署目录存在未提交修改、分支偏离或 SSH GitHub 通道异常 | 登录 Mac Mini 执行 `git status`、`ssh -T git@github.com` 排查并保持 `main` 干净 |
| `部署目录缺少 .env 文件` / 缺少 `CREDENTIAL_ENCRYPTION_KEY` | `.env` 未准备或主密钥为空 | 按「前置条件」补齐 `.env` 后重试 |
| 构建期依赖下载慢或消耗代理流量 | `.env` 未开启国内源开关 | 在 Mac Mini `.env` 中确认已设置 `BUILD_CN_MIRROR=1` 和 `UV_IMAGE=ghcr.1ms.run/astral-sh/uv:latest` |
| 健康检查失败 | 容器启动失败、数据库迁移异常或依赖未就绪 | 查看脚本末尾自动打印的 `docker compose --profile deploy ps -a` 与 `logs --tail=60 gateway web app` |
| 拆分图层 / 抠图报「执行失败，请重试」 | worker 拿不到 rembg 权重，现场下载被网络拦截 | 见下方「预置模型权重」；同时确认 `MATTING_PROVIDER=auto` 可降级 |
| worker 容器被 SIGKILL（exit 137） | 权重超过容器内存上限（`bria-rmbg` 峰值约 7.7 GB） | 改用 `MATTING_MODEL=isnet-general-use` 或调大容器 VM 内存 |

远程调试：

```bash
ssh <MAC_MINI_USER>@<MAC_MINI_TAILSCALE_IP>
cd ~/apps/ai-photo-workspace
docker compose --profile deploy ps
docker compose --profile deploy logs --tail=80 gateway web app worker
```

### 预置模型权重

若 Mac Mini 所在网络无法在容器内直接下载 GitHub release 权重，权重需要预先放入持久化卷 `cv_models`（挂载在 `/root/.rembg`，`app` 与 `worker` 共用同一份）：

- `isnet-general-use` 用于拆分图层的抠图（`worker`）；
- `sam` 用于画布点选（`app`）。

```bash
# 1. 在可访问 GitHub 的开发机下载（缓存到 ~/.rembg/models/<模型名>/）
cd backend
uv run python -c 'from rembg import new_session; new_session("isnet-general-use")'
uv run python -c 'from rembg import new_session; new_session("sam", sam_quant=True)'

# 2. 经 Tailscale 或局域网拷到 Mac Mini
scp ~/.rembg/models/isnet-general-use/isnet-general-use.onnx <MAC_MINI_USER>@<MAC_MINI_TAILSCALE_IP>:/tmp/
scp ~/.rembg/models/sam/sam_vit_b_01ec64.encoder.quant.onnx \
    ~/.rembg/models/sam/sam_vit_b_01ec64.decoder.quant.onnx <MAC_MINI_USER>@<MAC_MINI_TAILSCALE_IP>:/tmp/

# 3. 放入共享卷
ssh <MAC_MINI_USER>@<MAC_MINI_TAILSCALE_IP> 'cd ~/apps/ai-photo-workspace && \
  docker compose --profile deploy exec -T app mkdir -p /root/.rembg/models/isnet-general-use /root/.rembg/models/sam && \
  docker compose --profile deploy cp /tmp/isnet-general-use.onnx app:/root/.rembg/models/isnet-general-use/isnet-general-use.onnx && \
  docker compose --profile deploy cp /tmp/sam_vit_b_01ec64.encoder.quant.onnx app:/root/.rembg/models/sam/sam_vit_b_01ec64.encoder.quant.onnx && \
  docker compose --profile deploy cp /tmp/sam_vit_b_01ec64.decoder.quant.onnx app:/root/.rembg/models/sam/sam_vit_b_01ec64.decoder.quant.onnx'

# 4. 自检（不调用任何收费接口）
ssh <MAC_MINI_USER>@<MAC_MINI_TAILSCALE_IP> 'cd ~/apps/ai-photo-workspace && \
  docker compose --profile deploy exec -T worker /app/backend/.venv/bin/python -c "from rembg import new_session; print(new_session(\"isnet-general-use\"))" && \
  docker compose --profile deploy exec -T app /app/backend/.venv/bin/python -c "from rembg import new_session; print(new_session(\"sam\", sam_quant=True))"'
```

## 安全模型

| 项 | 措施 |
| --- | --- |
| 公开仓库风险 | 不使用 self-hosted runner；deploy 仅在本人主仓库 `push: main` / `workflow_dispatch` 触发 |
| 网络边界 | CD 经 Tailscale 私网直连，不在工作流硬编码主机名、用户名或主机指纹；Compose 所有端口默认仅绑 `127.0.0.1` |
| 凭证最小化 | Tailscale OAuth（限定 `tag:ci`）与部署 SSH 私钥仅存于 GitHub Secrets |
| 仓库权限 | workflow 声明 `permissions: contents: read` |
| 敏感文件 | `.env` 不入库，服务端仅维护一份 `.env`；`git pull --ff-only` 不覆盖本地未提交状态 |

## 相关文件

| 文件 | 说明 |
| --- | --- |
| `.github/workflows/ci.yml` | PR 校验（后端 ruff、前端 lint/build、Compose 配置校验） |
| `.github/workflows/deploy.yml` | 合并 `main` 后经 Tailscale 触发 Mac Mini 部署 |
| `scripts/deploy-mac-mini.sh` | Mac Mini 独立部署与健康验收脚本（CI 与本地手动触发共用） |
| `deploy/nginx/default.conf` | Nginx 同源反向代理网关配置（`/api`、`/events` SSE 与 Nitro SSR 分流） |
| `Dockerfile` | 单文件多目标构建（`web` + `backend`，支持 `BUILD_CN_MIRROR` / `UV_IMAGE` 国内源开关） |
| `docker-compose.yml` | 基础设施 + deploy profile（默认 `127.0.0.1` 绑定、`app`/`worker` 共享后端镜像） |

## 相关文档

| 文档 | 内容 |
| --- | --- |
| [latency-diagnostics.md](./latency-diagnostics.md) | 线上访问慢时如何判断瓶颈在代码、服务器还是网络链路 |
| [container-memory-diagnostics.md](./container-memory-diagnostics.md) | 容器内存占用异常时如何定位来源、判断是否持续增长 |
| [macmini-as-cloud-server.md](./macmini-as-cloud-server.md) | Mac mini 常驻与内网穿透基础配置 |
