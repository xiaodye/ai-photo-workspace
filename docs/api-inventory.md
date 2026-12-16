# 后端接口清单

## 统计口径

按当前代码生成的 OpenAPI 路由清单核对（未调用运行中的服务）。同一路径的不同请求方法分别计数。

- **37 个接口操作**，覆盖 **28 个不同 URL 路径**。
- **36 个普通 HTTP 接口 + 1 个 SSE 实时事件接口**。
- **33 个接口要求登录**，通过名为 `session` 的 HttpOnly Cookie 校验身份。
- 4 个接口不依赖登录 Cookie：健康检查、注册、登录、退出登录。退出登录只清 Cookie。
- 不计入框架文档端点、静态资源与前端路由兜底，也不计入第三方服务和内部 Python 工具函数。
- 方法分布：GET 16、POST 17、PUT 1、PATCH 1、DELETE 2。

| 模块 | 数量 |
|---|---:|
| 健康检查 | 1 |
| 认证与账号 | 4 |
| 个人模型设置 | 3 |
| 图片素材 | 4 |
| 图片生成与任务查询 | 2 |
| 编辑会话与 Agent | 18 |
| 批处理 | 4 |
| 实时事件（SSE） | 1 |
| **合计** | **37** |

## 完整清单

说明：`{session_id}` / `{asset_id}` / `{run_id}` / `{turn_id}` 等是路径参数；请求体默认 JSON，上传为 multipart/form-data。下面的返回类型名对应 `backend/app/schemas/` 中的模型。GET 接口无请求体不代表没有路径或查询参数。

### 1. 健康检查（1 个）

无需登录。

| 方法 | 完整路径 | 用途 | 请求体 | 成功返回 |
|---|---|---|---|---|
| GET | `/api/health` | 返回 API、数据库和对象存储的健康状态 | — | 200 · `object` |

### 2. 认证与账号（4 个）

仅 `/api/auth/me` 需要登录，其余三个不依赖已登录身份。

| 方法 | 完整路径 | 用途 | 请求体 | 成功返回 |
|---|---|---|---|---|
| POST | `/api/auth/register` | 注册账号并建立登录会话 | `Credentials`：`username`, `password` | 201 · `UserOut` |
| POST | `/api/auth/login` | 校验账号密码并建立登录会话 | `Credentials`：`username`, `password` | 200 · `UserOut` |
| POST | `/api/auth/logout` | 清除当前登录会话 | — | 204 · `无响应体` |
| GET | `/api/auth/me` | 返回当前登录用户的信息 | — | 200 · `UserOut` |

### 3. 个人模型设置（3 个）

本组均需登录。

| 方法 | 完整路径 | 用途 | 请求体 | 成功返回 |
|---|---|---|---|---|
| GET | `/api/model-settings` | 查看当前账号的脱敏模型设置 | — | 200 · `ModelSettingsOut` |
| PUT | `/api/model-settings` | 验证并保存当前账号自己的模型 Key 与模型名 | `ModelSettingsIn`：`api_key`, `planner_model`, `text_to_image_model`, `image_edit_model`, `verify` | 200 · `ModelSettingsOut` |
| DELETE | `/api/model-settings` | 删除当前账号的模型配置 | — | 204 · `无响应体` |

### 4. 图片素材（4 个）

本组均需登录。

| 方法 | 完整路径 | 用途 | 请求体 | 成功返回 |
|---|---|---|---|---|
| POST | `/api/assets` | 上传图片并创建素材记录 | multipart/form-data：`file`（图片） | 201 · `AssetOut` |
| GET | `/api/assets` | 返回当前用户的素材列表 | — | 200 · `list[AssetOut]` |
| GET | `/api/assets/library` | 返回按会话分组的素材库 | — | 200 · `list[LibraryGroupOut]` |
| GET | `/api/assets/{asset_id}` | 返回指定素材的信息与访问地址 | — | 200 · `AssetOut` |

- `GET /api/assets`：查询参数 `limit`，默认 `50`，范围 `1～200`。

- `GET /api/assets/library`：查询参数 `limit`，默认 `50`，范围 `1～200`。

### 5. 图片生成与任务查询（2 个）

本组均需登录。

| 方法 | 完整路径 | 用途 | 请求体 | 成功返回 |
|---|---|---|---|---|
| POST | `/api/generations` | 提交图片生成任务 | `GenerateIn`：`prompt`, `ratio`, `count`, `negative_prompt`, `seed`, `reference_asset_ids` | 202 · `RunOut` |
| GET | `/api/runs/{run_id}` | 返回工具任务的状态与结果 | — | 200 · `RunOut` |

### 6. 编辑会话与 Agent（18 个）

本组均需登录。

| 方法 | 完整路径 | 用途 | 请求体 | 成功返回 |
|---|---|---|---|---|
| POST | `/api/sessions` | 根据选定素材创建编辑会话 | `SessionCreateIn`：`current_asset_id`, `asset_ids`, `title` | 201 · `SessionDetailOut` |
| GET | `/api/sessions` | 返回当前用户的编辑会话列表 | — | 200 · `list[SessionOut]` |
| GET | `/api/sessions/{session_id}` | 返回指定编辑会话的详情 | — | 200 · `SessionDetailOut` |
| PATCH | `/api/sessions/{session_id}` | 更新会话标题和当前采用的素材 | `SessionPatchIn`：`title`, `current_asset_id` | 200 · `SessionDetailOut` |
| POST | `/api/sessions/{session_id}/selection/prepare` | 预加载当前画布的选区推理特征 | — | 204 · `无响应体` |
| POST | `/api/sessions/{session_id}/selection` | 根据点选或笔刷轨迹创建选区 | `SelectIn`：`revision`, `points`, `strokes`, `radius`, `append` | 200 · `SelectionOut` |
| GET | `/api/sessions/{session_id}/selection` | 返回当前画布版本的选区 | — | 200 · `SelectionOut / null` |
| DELETE | `/api/sessions/{session_id}/selection` | 清除会话的当前选区 | — | 204 · `无响应体` |
| POST | `/api/sessions/{session_id}/tools` | 提交编辑工具任务并返回最新会话 | `ToolInvokeIn`：`tool`, `params` | 202 · `ToolInvokeOut` |
| POST | `/api/sessions/{session_id}/undo` | 撤销会话的上一次编辑 | — | 200 · `SessionDetailOut` |
| POST | `/api/sessions/{session_id}/redo` | 重做会话的下一条编辑 | — | 200 · `SessionDetailOut` |
| GET | `/api/sessions/{session_id}/history` | 返回会话的编辑历史 | — | 200 · `list[HistoryOut]` |
| POST | `/api/sessions/{session_id}/exports` | 打包并下载会话的导出图片 | `ExportIn`：`asset_ids` | 200 · `ZIP 文件` |
| GET | `/api/sessions/{session_id}/messages` | 返回会话中的 Agent 对话记录 | — | 200 · `list[TurnOut]` |
| POST | `/api/sessions/{session_id}/messages` | 提交自然语言编辑指令并创建执行计划 | `MessageIn`：`text` | 201 · `TurnOut` |
| POST | `/api/sessions/{session_id}/messages/{turn_id}/confirm` | 确认并启动本轮编辑计划 | — | 200 · `TurnOut` |
| POST | `/api/sessions/{session_id}/messages/{turn_id}/cancel` | 取消本轮编辑计划 | — | 200 · `TurnOut` |
| POST | `/api/sessions/{session_id}/messages/{turn_id}/retry` | 重试本轮计划中失败的步骤 | — | 200 · `TurnOut` |

- `GET /api/sessions`：查询参数 `limit`，默认 `50`，范围 `1～200`。

### 7. 批处理（4 个）

本组均需登录。

| 方法 | 完整路径 | 用途 | 请求体 | 成功返回 |
|---|---|---|---|---|
| POST | `/api/batches` | 提交批量图片处理任务 | `BatchIn`：`asset_ids`, `operations`, `formats` | 202 · `RunOut` |
| GET | `/api/batches` | 返回当前用户的批处理任务列表 | — | 200 · `list[BatchOut]` |
| GET | `/api/batches/{run_id}` | 返回批处理任务及逐项处理结果 | — | 200 · `BatchOut` |
| GET | `/api/batches/{run_id}/export` | 打包并下载批处理成品 | — | 200 · `ZIP 文件` |

- `GET /api/batches`：查询参数 `limit`，默认 `20`，范围 `1～50`。

### 8. 实时事件（SSE）（1 个）

本组均需登录。

| 方法 | 完整路径 | 用途 | 请求体 | 成功返回 |
|---|---|---|---|---|
| GET | `/events/runs/{run_id}` | 订阅并推送指定任务的实时执行状态 | — | 200 · `SSE 流（text/event-stream）` |

SSE 不在 `/api` 前缀下。先推送任务状态快照，随后推送进度；任务终态后结束连接，支持心跳，流持续上限约 600 秒。

## 请求体字段速查

`*` 表示必填。精确长度、枚举和嵌套校验以请求模型及 OpenAPI 为准。

### `Credentials`

| 字段 | 类型 | 必填 | 默认值 |
|---|---|---|---|
| `username` | `string` | * | `—` |
| `password` | `string` | * | `—` |

### `ModelSettingsIn`

| 字段 | 类型 | 必填 | 默认值 |
|---|---|---|---|
| `api_key` | `string / null` | 否 | `由模型补全` |
| `planner_model` | `string` | * | `—` |
| `text_to_image_model` | `string` | * | `—` |
| `image_edit_model` | `string` | * | `—` |
| `verify` | `boolean` | 否 | `true` |

### `GenerateIn`

| 字段 | 类型 | 必填 | 默认值 |
|---|---|---|---|
| `prompt` | `string` | * | `—` |
| `ratio` | `Ratio` | 否 | `"1:1"` |
| `count` | `integer` | 否 | `4` |
| `negative_prompt` | `string / null` | 否 | `由模型补全` |
| `seed` | `integer / null` | 否 | `由模型补全` |
| `reference_asset_ids` | `list[string]` | 否 | `[]` |

### `SessionCreateIn`

| 字段 | 类型 | 必填 | 默认值 |
|---|---|---|---|
| `current_asset_id` | `string` | * | `—` |
| `asset_ids` | `list[string]` | 否 | `[]` |
| `title` | `string / null` | 否 | `由模型补全` |

### `SessionPatchIn`

| 字段 | 类型 | 必填 | 默认值 |
|---|---|---|---|
| `title` | `string / null` | 否 | `由模型补全` |
| `current_asset_id` | `string / null` | 否 | `由模型补全` |

### `SelectIn`

| 字段 | 类型 | 必填 | 默认值 |
|---|---|---|---|
| `revision` | `integer` | * | `—` |
| `points` | `list[PointIn]` | 否 | `[]` |
| `strokes` | `list[list[PointIn]]` | 否 | `[]` |
| `radius` | `number` | 否 | `0.03` |
| `append` | `boolean` | 否 | `false` |

### `ToolInvokeIn`

| 字段 | 类型 | 必填 | 默认值 |
|---|---|---|---|
| `tool` | `string` | * | `—` |
| `params` | `object` | 否 | `{}` |

### `ExportIn`

| 字段 | 类型 | 必填 | 默认值 |
|---|---|---|---|
| `asset_ids` | `list[string]` | 否 | `[]` |

### `MessageIn`

| 字段 | 类型 | 必填 | 默认值 |
|---|---|---|---|
| `text` | `string` | * | `—` |

### `BatchIn`

| 字段 | 类型 | 必填 | 默认值 |
|---|---|---|---|
| `asset_ids` | `list[string]` | * | `—` |
| `operations` | `list[BatchOpIn]` | * | `—` |
| `formats` | `list[string]` | 否 | `由模型补全` |

## 工具能力与接口数量不是同一个概念

当前共注册 **22 种工具**。会话工具统一从 `POST /api/sessions/{session_id}/tools` 进入，请求体为 `{"tool": "工具名", "params": {...}}`；专门的生成、批处理入口也会使用工具服务。是否要求会话、是否允许该入口调用，仍受工具自身约束。

| 注册名 | 中文名称 | 队列执行 | 要求编辑会话 |
|---|---|---|---|
| `generate_image` | 生成图片 | 是 | 否 |
| `replace_background` | 换背景 | 是 | 是 |
| `expand_canvas` | 扩图 | 是 | 是 |
| `upscale_image` | 超分 | 是 | 是 |
| `remove_background` | 去背景 | 是 | 是 |
| `adjust_image` | 调色 | 是 | 是 |
| `erase_region` | 局部消除 | 是 | 是 |
| `replace_region` | 局部替换 | 是 | 是 |
| `split_layers` | 拆层 | 是 | 是 |
| `promote_object_to_layer` | 提升为图层 | 是 | 是 |
| `generate_marketing` | 营销图 | 是 | 是 |
| `prepare_delivery_sizes` | 投放尺寸 | 否 | 是 |
| `batch_process` | 批量处理 | 是 | 否 |
| `crop_canvas` | 裁剪 | 否 | 是 |
| `flip_layer` | 翻转 | 否 | 是 |
| `set_layer_opacity` | 透明度 | 否 | 是 |
| `set_layer_visible` | 显隐 | 否 | 是 |
| `set_layer_text` | 改文字 | 否 | 是 |
| `reorder_layer` | 图层顺序 | 否 | 是 |
| `scale_layer` | 缩放 | 否 | 是 |
| `rotate_layer` | 旋转 | 否 | 是 |
| `move_layer` | 移动 | 否 | 是 |

注意：工具入口返回 202 不代表每一种工具都会在后台排队；`queued=False` 的工具可以在提交过程中同步执行。

## 调用链概览

```text
注册/登录 → 获取 session Cookie
  ├─ 上传素材 → 创建编辑会话
  │    ├─ 点选/笔刷 → 生成选区
  │    ├─ 调用工具 → 更新画布与历史 → 撤销/重做
  │    ├─ 发送自然语言 → 生成计划 → 确认/取消/重试
  │    └─ 导出 ZIP
  ├─ 提交图片生成 → 获得任务 ID
  └─ 提交批处理 → 获得任务 ID → 查询逐项结果 → 导出 ZIP

任务进度：GET /api/runs/{run_id} 或 GET /events/runs/{run_id}
```

## 框架与托管端点（未计入 37 个）

- `GET /api/docs`：Swagger UI。
- `GET /api/openapi.json`：OpenAPI 规范。
- `GET /redoc`：ReDoc。
- `GET /docs/oauth2-redirect`：Swagger OAuth2 重定向辅助页。
- `GET /{full_path:path}`：仅在前端构建目录存在时注册的静态文件/SPA 兜底，不是业务 API。

## 阅读时需要注意

- 资源 ID 通常会按当前用户校验归属；未登录通常返回 401，不存在或无权访问的资源通常返回 404。
- 模型设置保存请求默认 `verify=true`，可能发起模型服务验证请求；本次盘点没有实际调用该接口或模型。
- 没有独立的“素材删除”“会话删除”“工具目录查询”HTTP 路由，也没有通用的 `/api/runs/{run_id}/cancel`、`/retry` 路由；现有取消/重试接口针对 Agent 计划轮次。
- 本文是当前工作区代码清单，不证明远程部署已同步，也不等于所有接口已完成联调。

## 依据与验证

- 挂载入口：`backend/app/main.py`。
- 路由实现：`backend/app/routers/*.py`；请求与返回结构：`backend/app/schemas/*.py`。
- 认证依赖：`backend/app/deps.py`；工具注册：`backend/app/tools/__init__.py`。
- 通过本地导入应用并生成 OpenAPI 统计，未进入应用 lifespan，未发出 HTTP 请求、未连接数据库、未执行任务。
- 与全部路由源文件的声明交叉核对；未运行依赖数据库/Redis/对象存储的集成测试。
