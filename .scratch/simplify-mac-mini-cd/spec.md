# 规格文档：简化 Mac Mini 持续部署流水线（Tailscale 直连 + 单文件容器构建）

**Status:** ready-for-agent

## Problem Statement

当前项目向远程 Mac Mini（位于家庭宽带内网）持续部署的链路既慢又重，与同机运行的其他服务（如 `etf-sentinel` 约 1–2 分钟完成部署）形成鲜明反差，实际使用中暴露出四类核心痛点：

1. **部署极慢且易损坏服务端 Git 仓库**：部署流水线每次都会在 GitHub 托管 runner 上完整拉取历史提交，临时下载 `cloudflared` 并通过 Cloudflare Tunnel 与 Access Service Token 经 SSH 隧道执行全量/增量 `rsync`（包含完整 `.git` 目录）。实测单次部署总耗时 7–11 分钟，其中仅代码同步就占用 6–10 分钟，而 Mac Mini 本机容器构建与重启在缓存命中时仅需 6–11 秒；同时 `rsync` 同步 `.git` 过程中还会导致服务端仓库出现短暂损坏（如 `bad object HEAD`）。
2. **服务器本地配置与维护脚本过于繁琐**：为了让国内网络下顺利拉取依赖，仓库额外维护了本地国内源构建文件、服务器覆盖配置模板以及近两百行的初始化改写脚本；一旦上游构建定义发生变动，脚本中的文本替换规则就容易失效。同时部署前强制检查三个本地文件齐全，增加了心智负担与排错成本。
3. **存在硬编码敏感运维信息与重复构建开销**：部署工作流中直接写死了 SSH 主机名、用户名、部署目录与主机指纹，不利于公开仓库的信息收敛与跨项目 Secrets 复用；容器编排中后端 API 与后台 Worker 各自构建相同的后端目标却未共享镜像名称，导致同一套约 1.65 GB 的后端镜像被重复构建与存储两份。
4. **简化构建的同时必须避免消耗本机代理流量**：Mac Mini 上运行着 OrbStack 与本机代理软件（FlClash），OrbStack 会自动将容器构建网络流量转发至代理。虽然 Docker Hub 基础镜像会命中 OrbStack 已配置的国内镜像源，但 `ghcr.io` 上的 `uv` 二进制、npm/pnpm 包、Debian `apt` 包以及 `uv.lock` 固定的 PyPI 下载地址若直接走海外官方源，在依赖变更时会下载数百兆内容并直接消耗代理流量。

## Solution

参考 `etf-sentinel` 的极简架构并结合本项目体量与代理流量约束，将持续部署改造为 **「Tailscale 直连拉取 + 独立部署脚本 + 单文件按需切换国内源」** 的轻量化方案：

1. **部署链路全面切换为 Tailscale + 远端 `git pull`**：
   - 保持 CI 与 CD 两个工作流拆分：PR 阶段运行 CI 门禁，合并到 `main` 或手动触发时由 CD 工作流直接部署，不重跑 CI 以追求最快上线速度，并保留仓库所有者安全门禁与并发串行锁。
   - CD 工作流通过 Tailscale 官方 GitHub Action（OAuth 客户端凭证 + `tag:ci`）直连内网 Mac Mini，彻底移除 `cloudflared` 下载、Cloudflare Access Service Token 与 `rsync` 同步；SSH 登录后由 Mac Mini 直接通过已配好的 SSH GitHub 通道执行 `git fetch` 与 `--ff-only` 拉取（实测约 4 秒完成），再调用仓库内独立的部署脚本。
   - GitHub Secrets 命名与 `etf-sentinel` 完全对齐，去除工作流内任何硬编码主机名、用户名或主机指纹；独立部署脚本同时支持开发者在本地电脑经 Tailscale SSH 一键手动触发部署。
2. **收敛容器编排与构建，Mac Mini 仅需保留一份 `.env`**：
   - 废弃本地国内源构建文件、服务器覆盖配置模板与初始化改写脚本，让唯一一份多目标构建定义与主容器编排文件开箱即可用于开发与 Mac Mini 生产部署。
   - 在唯一构建定义中默认保持海外官方源（对公开仓库通用友好），同时内置受环境变量控制的国内源构建参数（控制国内源开关与 `uv` 镜像来源）及 BuildKit 缓存挂载。在 Mac Mini 的 `.env` 中开启国内源开关后，构建期的 `uv` 镜像、npm/pnpm、Debian `apt` 及镜像内 `uv.lock` 下载地址全部走国内直连镜像源，Docker Hub 基础镜像继续沿用 OrbStack 已配置的国内镜像源，确保依赖下载不消耗本机代理流量。
   - 容器编排默认将宿主机暴露端口全部收敛至 `127.0.0.1` 回环地址（兼顾本机开发与 Mac Mini 生产安全），并让后端 API 与 Worker 共享同一个后端镜像名，消除重复构建与双份空间占用。
3. **极简远端验收与 Mac Mini 现场平滑切换**：
   - 将远端部署逻辑收敛进独立部署脚本，执行 `.env` 与加密主密钥校验、容器构建启动、Alembic 数据库迁移，以及对齐 `etf-sentinel` 的极简健康验收（`/api/health` 与首页 `/` 返回 200）。
   - 同步完成 Mac Mini 现场切换：保留原部署目录、原有 `.env`（仅追加国内源构建开关）与全部 Docker 数据卷不动，修复原目录的 Git 仓库状态并切换为 SSH 远端地址，清理服务器上已不再需要的旧本地覆盖文件与国内源构建文件。

## User Stories

1. 作为项目维护者，我希望代码合并到 `main` 后部署工作流直接经 Tailscale 连接 Mac Mini 并拉取代码，以便将单次部署耗时从 7–11 分钟缩短至 1–2 分钟级。
2. 作为项目维护者，我希望合并到 `main` 后 CD 工作流不再重复执行 PR 阶段已经跑过的 CI 检查，以便在保证 PR 门禁的前提下获得最快的上线反馈。
3. 作为项目维护者，我希望在 GitHub Actions 界面保留手动触发部署的能力，以便在补齐 Secrets、调整服务器环境变量或重试发布时一键重发。
4. 作为项目维护者，我希望部署工作流继续设置并发串行锁，以便短时间内连续合并多个 PR 时不会在 Mac Mini 上并发执行多次构建导致互相打架。
5. 作为公开仓库所有者，我希望部署工作流只在本人的主仓库下运行，且工作流文件中不硬编码任何服务器主机名、用户名或主机指纹，以便 fork 仓库既无法触碰我的机器，也不会在公开代码中暴露运维细节。
6. 作为同时维护多个自托管项目的开发者，我希望本项目的 Tailscale 与 Mac Mini 相关 GitHub Secrets 命名与 `etf-sentinel` 保持完全一致，以便记忆统一、配置规范可复用。
7. 作为日常使用 MacBook 通过 Tailscale 组网的开发者，我希望远端部署逻辑封装为仓库内的独立脚本，以便在需要时也能直接从本机经 Tailscale SSH 一条命令触发与 CI 完全一致的部署流程。
8. 作为 Mac Mini 主机运维者，我希望 Mac Mini 部署目录不再需要维护多份容易与仓库漂移的本地构建文件与覆盖编排文件，只需要维护一份 `.env` 文件即可正常运行和持续更新。
9. 作为使用按流量计费代理的 Mac Mini 主机运维者，我希望在依赖变更触发容器重建时，Docker Hub 基础镜像、`uv` 工具镜像、npm/pnpm 依赖、Debian 系统包和 Python 依赖全部命中国内直连镜像源，以便大体积依赖下载不消耗本机代理流量，只有极小的 Git 代码增量走代理通道。
10. 作为公开仓库的外部贡献者或海外部署用户，我希望仓库默认构建定义在未配置国内源环境变量时依然使用官方上游源，以便在 GitHub CI 或海外机器上零配置直接构建通过。
11. 作为 Mac Mini 主机运维者，我希望后端 API 与后台 Worker 在容器编排中共享同一个后端镜像，以便每次后端改动只构建一份镜像、只占用一份磁盘空间并加快构建速度。
12. 作为 Mac Mini 主机运维者，我希望容器编排默认将对外暴露的端口全部绑定到 `127.0.0.1`，以便即便服务器上不再维护覆盖配置文件，数据库、缓存、对象存储与网关也不会意外暴露到局域网或公网。
13. 作为在本地开发机上调试的开发者，我希望容器编排在默认回环绑定下继续支持本地基础设施启动，同时 Git 忽略规则继续保留对个人本地覆盖文件的忽略，以便我本地的自定义端口与域名标签配置不受影响。
14. 作为 Mac Mini 主机运维者，我希望部署脚本在构建启动前自动校验 `.env` 存在且 `CREDENTIAL_ENCRYPTION_KEY` 非空，并在开启平台密钥兜底时输出明确警告，以便避免部署表面成功却在线上保存用户密钥时才报错。
15. 作为 Mac Mini 主机运维者，我希望部署脚本在容器更新后自动执行数据库迁移（Alembic 升级至最新），并清理已移除的孤儿容器，以便数据结构与服务拓扑始终保持一致。
16. 作为项目维护者，我希望部署后的健康验收保持对齐 `etf-sentinel` 的极简风格，只验证接口健康端点与首页返回 200（失败时自动输出容器状态与最近日志），以便验收快、逻辑清晰、维护成本低。
17. 作为 Mac Mini 主机运维者，我希望此次现场切换严格保留原部署目录、原有 `.env` 中的加密主密钥与业务配置以及 PostgreSQL/Redis/MinIO/模型权重等全部既有 Docker 数据卷，以便线上用户账号、历史素材与模型缓存零丢失。
18. 作为 Mac Mini 主机运维者，我希望修复此前 `rsync` 造成异常的 Mac Mini Git 仓库状态并切换为 SSH 远端地址，且拉取采用 `--ff-only` 策略，以便既能快速安全拉取主分支，又不会在服务端意外覆盖未提交改动。
19. 作为查阅仓库文档的开发者或后续接手的 Agent，我希望部署文档、项目说明文档与协作指南同步更新为新的 Tailscale 与单文件构建方案，不再残留已废弃的 Cloudflare Tunnel 部署、三件套本地文件与初始化脚本说明。

## Implementation Decisions

### 1. 工作流拆分与 Tailscale 部署链路
- 保持 CI 与 CD 为两个独立工作流：
  - CI 工作流继续在 PR 与手动触发时运行后端检查、前端检查与构建、容器编排配置校验；移除其中对已废弃服务器覆盖模板的校验步骤，仅校验主容器编排文件。
  - CD 工作流在 `main` 分支推送与手动触发时运行，不等待 CI 重新执行；保留仓库所有者守卫条件（仅限 `xiaodye`）与单并发部署锁（不取消进行中的部署）。
- CD 工作流完全对齐 `etf-sentinel` 的接入方式：
  - 前置校验必需的 GitHub Secrets 是否齐全，缺失时立即失败并提示参考部署文档。
  - 全部 Secrets 命名对齐 `etf-sentinel`：必选 `TS_OAUTH_CLIENT_ID`、`TS_OAUTH_SECRET`、`MAC_MINI_HOST`、`MAC_MINI_USER`、`MAC_MINI_SSH_KEY`；可选 `MAC_MINI_SSH_KNOWN_HOSTS`（未提供时在 Tailscale 私网内通过 `ssh-keyscan` 获取 ed25519 主机密钥）与 `MAC_MINI_DEPLOY_DIR`（默认指向 Mac Mini 原有部署目录）。
  - 通过 Tailscale GitHub Action 使用 OAuth 凭证并以 `tag:ci` 加入网络，随后直接经 SSH 登录 Mac Mini，在部署目录中依次执行 `git fetch origin main`、`git checkout main`、`git pull --ff-only origin main`，最后传入本次触发的提交哈希调用独立部署脚本。
  - 移除所有 `cloudflared` 安装、Cloudflare Access Service Token 注入、`ProxyCommand`、`rsync` 同步以及工作流内嵌的冗长远程构建脚本。

### 2. 独立部署脚本契约
- 新增独立的 Mac Mini 部署脚本，供 GitHub Actions 与本地开发机经 Tailscale SSH 共用：
  - 自动补齐 macOS 常见 Docker/Homebrew 可执行路径，支持通过可选参数接收期望部署的提交哈希并在当前 `HEAD` 不一致时打印告警。
  - 前置检查 `.env` 文件存在且 `CREDENTIAL_ENCRYPTION_KEY` 非空；若开启了 `ALLOW_PLATFORM_KEY_FALLBACK` 则打印提醒日志。
  - 执行带部署 profile 的容器编排构建与启动（含 `--build` 与 `--remove-orphans`），随后在后端 API 容器内执行 Alembic 数据库迁移升级至最新。
  - 执行极简健康验收：在限定轮询时间内确认本机网关 `7302` 端口的 `/api/health` 返回正常且首页 `/` 返回 HTTP 200（且为 HTML 内容）；成功则输出版本与健康响应并退出 0，超时失败则打印容器列表与最近日志后退出非零。
  - 不再保留 `/auth`、`/editor/smoke` 及首屏 HTML 解析 CSS 链接的额外验收逻辑。

### 3. 单文件容器构建与国内源按需切换（零代理流量）
- 保留仓库内唯一一份多目标容器构建定义，移除已废弃的本地国内源构建文件、服务器覆盖配置模板与服务器初始化生成脚本：
  - 构建定义默认保持海外官方源，确保公开仓库开箱兼容海外环境与标准 CI。
  - 引入两个受构建参数控制的国内源开关：
    - `UV_IMAGE`（默认指向官方 `ghcr.io/astral-sh/uv:latest`；Mac Mini 开启国内源时指向 `ghcr.1ms.run/astral-sh/uv:latest`），解决 Docker `registry-mirrors` 不覆盖 `ghcr.io` 的问题。
    - `BUILD_CN_MIRROR`（默认 `0`；设为 `1` 时启用国内源）：在前端构建阶段切换 npm 与 pnpm 注册表至国内镜像（`registry.npmmirror.com`）；在后端构建阶段切换 Debian `apt` 源至阿里云镜像（`mirrors.aliyun.com`），并在镜像构建层内将 `uv.lock` 副本的 PyPI 下载地址改写为阿里云镜像（不改动仓库内锁文件，保留版本与校验哈希），同时放宽下载超时配置。
  - 无论是否开启国内源，前端 `pnpm install` 与后端 `uv sync` 均默认启用标准 BuildKit 缓存挂载，加速重复依赖安装。
  - Docker Hub 基础镜像（Node、Python、Nginx、PostgreSQL、Redis 等）继续依赖 Mac Mini 上 OrbStack 已配置的 `docker.1ms.run` 镜像加速，无需在编排文件中硬编码第三方代理域名。
- 主容器编排文件调整：
  - 将网关、PostgreSQL、Redis、MinIO 的宿主端口映射全部改为默认绑定 `127.0.0.1`，既满足本地开发直连，也保证 Mac Mini 在无覆盖配置文件的情况下不对外暴露内部端口。
  - 为后端 API 与后台 Worker 指定同一个共享的后端镜像名称（如统一后端镜像标签），避免 Compose 分别构建与保存两份相同的后端镜像。
  - 将 `BUILD_CN_MIRROR` 与 `UV_IMAGE` 从 `.env` 通过变量插值透传给构建参数（带海外默认值），使 Mac Mini 仅通过 `.env` 即可控制国内源开关。
  - Git 忽略规则继续保留对可选本地覆盖配置文件的忽略，不干扰开发机本机个性覆盖；不再需要为服务器维护额外的覆盖文件。

### 4. 文档同步与 Mac Mini 现场切换
- 同步更新 Mac Mini 部署指南、项目主页说明文档与协作指南：
  - 将部署架构、前置条件、一次性配置步骤（Tailscale OAuth + SSH 密钥 + GitHub Secrets）、`.env` 国内源开关说明以及本地经 Tailscale 手动触发部署的方法更新到位。
  - 清理文档中关于 Cloudflare Tunnel SSH 隧道、`rsync`、本地三件套文件及初始化脚本的过时说明（注意：站点对外公网 HTTP/S3 访问本身仍通过既有的 Cloudflare Tunnel，仅 SSH/CD 通道切换为 Tailscale）。
- Mac Mini 现场切换范围（经 Tailscale SSH 操作）：
  - 保持原部署目录不变，严格保护原有 `.env` 内容与全部既有 Docker 命名数据卷不丢失。
  - 为 Mac Mini 上的 `.env` 追加 `BUILD_CN_MIRROR=1` 与 `UV_IMAGE=ghcr.1ms.run/astral-sh/uv:latest`。
  - 修复原部署目录损坏的 Git 仓库状态并将 `origin` 切换为 SSH 地址，验证 `git fetch` 与 `git pull --ff-only` 正常可用。
  - 移除服务器上已废弃的本地国内源构建文件与旧覆盖配置文件，实跑新部署脚本确认服务在单 `.env` 模式下健康运行。
  - GitHub 仓库 Secrets 补齐由用户完成（可复用 `etf-sentinel` 同套 Tailscale OAuth 凭证与 Mac Mini SSH 密钥），首次线上自动部署验证通过后再清理旧的 Cloudflare Access / SSH Secrets。

## Testing Decisions

### 测试原则
- **只验证外部可观测行为与真实部署边界契约**，不针对脚本内部语句或容器内部实现细节编写脆弱的单元测试。
- 优先使用最高层、数量最少的现有接缝（两条接缝覆盖全部改动）。

### 测试接缝
1. **最高层端到端部署接缝：Mac Mini 经 Tailscale SSH 实跑完整远端部署链路**
   - 覆盖范围：Git SSH 拉取、唯一多目标容器构建（含国内源构建参数）、主容器编排、独立部署脚本与 Mac Mini 线上拓扑。
   - 验证外部可观测行为：
     - 清理旧的本地构建文件与覆盖配置文件、仅保留 `.env`（含国内源开关）后，执行 `git fetch/pull --ff-only` 与部署脚本能够完整跑通；
     - 构建日志确认 `uv`、npm/pnpm、Debian `apt` 与 PyPI 下载均走国内镜像源（且后端 API 与 Worker 共用同一后端镜像 ID，无重复构建）；
     - 容器启动后所有宿主机暴露端口均仅绑定在 `127.0.0.1`，`alembic upgrade head` 执行成功，`/api/health` 与 `/` 返回 HTTP 200；
     - 原有 `.env` 加密主密钥及数据库/对象存储/模型权重数据卷保持完好；
     - 在隔离临时目录中验证缺失 `.env` 或空 `CREDENTIAL_ENCRYPTION_KEY` 时，部署脚本会提前以非零退出并输出明确报错。
2. **静态配置契约 + 线上 Actions 闭环接缝**
   - 合并前复用既有静态校验接缝：主容器编排配置解析（不依赖覆盖模板）、部署脚本 Shell 语法检查（`bash -n`）、`git diff --check`；若涉及 CI 配置变更则同步确认工作流语法无误。
   - 合并且用户补齐 GitHub Secrets 后，通过一次 `workflow_dispatch`（或合并到 `main`）验收 GitHub Actions → Tailscale OAuth 组网 → SSH 登录 Mac Mini → 拉取与部署完成的全自动闭环，并核对总耗时降至 1–2 分钟级。

### 既有参考（Prior Art）
- `etf-sentinel` 的 Tailscale GitHub Actions 工作流与独立部署脚本（`curl` 轮询健康接口与首页验收）。
- 本仓库既有 CI 中的 Compose 配置校验命令与 `git diff --check` 规范。

## Out of Scope

- **不改变公网对外访问入口**：线上用户访问站点与对象存储仍走现有同源 Nginx 网关与既有的公网反向代理/Cloudflare Tunnel，本次仅替换 CD 运维通道为 Tailscale。
- **不合并 CI 与 CD 工作流，不在 CI 中新增 `pytest` 依赖服务**：CI 检查项维持现有范围与速度，不引入数据库/Redis/MinIO 容器服务拉长 PR 检查耗时。
- **不修改应用业务逻辑、数据库结构或前端/后端运行时架构**：不改动任何 FastAPI 接口、ARQ 任务、TanStack Start SSR 行为、Nginx 路由规则或鉴权逻辑。
- **不替用户直接写入或删除 GitHub 仓库 Secrets**：GitHub Secrets 的新增（Tailscale OAuth 与 Mac Mini 凭证）及旧 Secrets 的清理留由用户在仓库后台操作确认。
- **不自动迁移 Mac Mini 部署目录路径**：保持既有部署目录不变，不搬迁至桌面代码目录。

## Further Notes

- **零代理流量保障边界**：开启 `BUILD_CN_MIRROR=1` 与 `UV_IMAGE=ghcr.1ms.run/astral-sh/uv:latest` 后，所有百兆级构建依赖与镜像拉取均走国内直连镜像源（在 Mac Mini FlClash 规则模式下命中直连规则）；每次部署仅有 `git fetch` 拉取的几 KB 至几十 KB 代码增量经由本机代理访问 GitHub，对代理流量几乎无感知。
- **切换期间的兜底顺序**：在合并本变更到 `main` 之前（或同时），建议先在 GitHub 仓库 Secrets 中配置好 `TS_OAUTH_CLIENT_ID`、`TS_OAUTH_SECRET`、`MAC_MINI_HOST`、`MAC_MINI_USER`、`MAC_MINI_SSH_KEY`（可直接复用 `etf-sentinel` 的同套值），合并后即可一次性验证新 CD 闭环；验证通过后再删除旧的 `CF_ACCESS_CLIENT_ID`、`CF_ACCESS_CLIENT_SECRET` 与 `SSH_PRIVATE_KEY`。
- **本地本机覆盖文件提示**：若你在日常开发的 MacBook 上存在未入库的本地覆盖文件且原先引用了已废弃的本地国内源构建文件，实施完成后需一并移除其中的构建文件指向或改用 `.env` 的 `BUILD_CN_MIRROR=1`，避免本机容器构建找不到旧文件。
