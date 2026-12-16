# 数据库 JSONB 字段与带注释示例

依据当前仓库模型及读写逻辑整理。**以下均为虚构示例，不是运行中数据库导出**；素材 UUID 仅用于说明结构，没有加载对应图片。JSONC 中的 `//` 注释用于阅读，不能原样写入 JSONB，写入前需去掉注释。

## 1. JSONB 字段清单

| 表与字段 | 顶层结构 | 保存什么 | 实际结构来源 |
|---|---|---|---|
| `edit_sessions.document` | 对象 | 当前画布尺寸、图层列表 | `backend/app/layers.py` |
| `edit_history.params` | 对象 | 操作参数；一般编辑会追加 `before` 快照 | `backend/app/services/sessions.py` |
| `edit_history.result` | 对象 | 操作结果及操作后画布、当前素材、修订号 | `backend/app/services/sessions.py` |
| `agent_runs.plan` | 数组 | 工具执行步骤、依赖、步骤状态与工具任务 ID | `backend/app/agent/plan.py` |
| `tool_runs.params` | 对象 | 工具参数，结构取决于工具注册的参数模型 | `backend/app/tools/*.py` |
| `tool_runs.result` | 对象 | 工具结果，可能包含画布或新素材 ID 等 | `backend/app/tools/*.py` |

数据库列声明为 JSONB 不代表它自动验证这些内部字段；画布与工具参数的主要结构校验发生在应用层。

## 2. 画布：`edit_sessions.document`

示例场景：1200 × 900 的画布，依次叠放背景、商品主体和标题文字。下面完整列出当前 `Layer` 模型的字段，便于看清图片层与文字层共用一个结构；模型补全默认值后也会带上图片层不使用的文字字段。

```jsonc
{
  "width": 1200, // 画布宽度，单位：像素
  "height": 900, // 画布高度；不是视口缩放后的显示尺寸
  "layers": [ // 从底到顶排列，数组最后一个图层显示在最前面
    {
      "id": "background", // 画布内的图层 ID，不是数据库主键
      "kind": "image", // 图片图层；类型枚举还包括 text 和 shape
      "name": "背景",
      "width": 1200, // 图层未缩放的宽度
      "height": 900,
      "asset_id": "11111111-1111-4111-8111-111111111111", // 逻辑引用 assets.id，不是数据库外键
      "transform": {
        "x": 0, // 未缩放框左上角，相对画布原点的像素坐标
        "y": 0,
        "scale_x": 1, // 缩放倍率；负值同时表示水平翻转
        "scale_y": 1, // 负值同时表示垂直翻转
        "rotation": 0 // 绝对旋转角度，单位：度；顺时针为正
      },
      "opacity": 1, // 0 为完全透明，1 为完全不透明
      "visible": true, // false 表示不参与绘制，不是删除图层
      "locked": true, // 前端锁定控制，不是数据库锁或权限控制
      "source_hash": null, // 拆层选区指纹，用于识别重复拆层对象
      "text": null, // 图片层没有文字内容
      "font_size": 24, // 通用模型的默认字段，图片层渲染时不使用
      "fill": "#141414" // 同上，主要由文字层使用
    },
    {
      "id": "subject",
      "kind": "image",
      "name": "商品主体",
      "width": 500,
      "height": 600,
      "asset_id": "22222222-2222-4222-8222-222222222222", // 透明背景的主体图片素材
      "transform": {
        "x": 350,
        "y": 180,
        "scale_x": 0.8, // 缩放后内容宽度约为 500 × 0.8 = 400 像素
        "scale_y": 0.8,
        "rotation": -8 // 逆时针旋转 8 度
      },
      "opacity": 0.95,
      "visible": true,
      "locked": false,
      "source_hash": null,
      "text": null,
      "font_size": 24,
      "fill": "#141414"
    },
    {
      "id": "text-title", // 文字图层 ID 示例，不代表数据库中的真实记录
      "kind": "text",
      "name": "标题",
      "width": 900, // 文字渲染框的尺寸
      "height": 100,
      "asset_id": null, // 文字直接保存在文档中，不必绑定图片素材
      "transform": { "x": 150, "y": 60, "scale_x": 1, "scale_y": 1, "rotation": 0 },
      "opacity": 1,
      "visible": true,
      "locked": false,
      "source_hash": null,
      "text": "秋季新品 · 轻装出发", // 可编辑文字，不是图片像素
      "font_size": 48, // 字号，单位：画布像素
      "fill": "#141414" // 文字颜色
    }
  ]
}
```

### 图层结构的几个边界

- `layers` 是 JSON 数组，不是独立的关系表；后端没有单独的 `layers` 数据库表。
- `id` 是图层定位标识，不是 UUID 数据库主键；模型不会仅凭这个字段自动建立唯一约束。
- `asset_id` 是 JSON 中的逻辑引用，不享受数据库外键约束。图片字节仍存放在对象存储中。
- `x/y` 是**未缩放框**左上角，旋转和缩放围绕图层中心执行。不能简单把 `x/y` 当成旋转缩放后最终包围框的左上角。
- `kind` 声明了 `image / text / shape`，但当前后端合成器主要处理 `image` 和 `text`，不能据枚举值就认为任意形状已支持渲染。
- `locked` 用于前端编辑控制，不是数据库行锁，也不是防止服务端修改的权限边界。
- 新建会话通常只有一个锁定的 `base` 图片图层；这里展示的是拆层并带文字后的示意状态。

## 3. 一次移动如何写入工具任务和编辑历史

场景：把商品主体向右移动 40 像素，`x` 从 350 变成 390。

### `tool_runs.params`

同一条 `tool_runs` 记录的 `tool` 列为 `move_layer`；`tool` 不在下面的 JSONB 参数内部。

```jsonc
// 只保存执行参数；不保存历史 before 快照。
{
  "layer_id": "subject",
  "dx": 40,
  "dy": 0
}
```

### `tool_runs.result`

`move_layer` 当前返回更新后的整份文档，不是仅返回变更字段。其他工具可返回不同结构，例如拆层工具返回 `document` 和 `asset_ids`，不能认为所有结果都固定拥有这些键。

```jsonc
// 实际完整示例：subject.transform.x 已变为 390。
{
  "document": {
    "width": 1200,
    "height": 900,
    "layers": [
      {
        "id": "background",
        "kind": "image",
        "name": "背景",
        "width": 1200,
        "height": 900,
        "asset_id": "11111111-1111-4111-8111-111111111111",
        "transform": {
          "x": 0.0,
          "y": 0.0,
          "scale_x": 1.0,
          "scale_y": 1.0,
          "rotation": 0.0
        },
        "opacity": 1.0,
        "visible": true,
        "locked": true,
        "source_hash": null,
        "text": null,
        "font_size": 24.0,
        "fill": "#141414"
      },
      {
        "id": "subject",
        "kind": "image",
        "name": "商品主体",
        "width": 500,
        "height": 600,
        "asset_id": "22222222-2222-4222-8222-222222222222",
        "transform": {
          "x": 390.0,
          "y": 180.0,
          "scale_x": 0.8,
          "scale_y": 0.8,
          "rotation": -8.0
        },
        "opacity": 0.95,
        "visible": true,
        "locked": false,
        "source_hash": null,
        "text": null,
        "font_size": 24.0,
        "fill": "#141414"
      },
      {
        "id": "text-title",
        "kind": "text",
        "name": "标题",
        "width": 900,
        "height": 100,
        "asset_id": null,
        "transform": {
          "x": 150.0,
          "y": 60.0,
          "scale_x": 1.0,
          "scale_y": 1.0,
          "rotation": 0.0
        },
        "opacity": 1.0,
        "visible": true,
        "locked": false,
        "source_hash": null,
        "text": "秋季新品 · 轻装出发",
        "font_size": 48.0,
        "fill": "#141414"
      }
    ]
  }
}
```

### `edit_history.params`

一般编辑走 `apply_edit`，在工具参数之外追加操作前的 `before` 快照；不是把 `before` 塞进 `tool_runs.params`。初始会话创建记录是特例，不要求每条历史都有 `before`。

```jsonc
// before 保存旧 document、旧 current_asset_id、旧 revision。
{
  "layer_id": "subject",
  "dx": 40,
  "dy": 0,
  "before": {
    "document": {
      "width": 1200,
      "height": 900,
      "layers": [
        {
          "id": "background",
          "kind": "image",
          "name": "背景",
          "width": 1200,
          "height": 900,
          "asset_id": "11111111-1111-4111-8111-111111111111",
          "transform": {
            "x": 0.0,
            "y": 0.0,
            "scale_x": 1.0,
            "scale_y": 1.0,
            "rotation": 0.0
          },
          "opacity": 1.0,
          "visible": true,
          "locked": true,
          "source_hash": null,
          "text": null,
          "font_size": 24.0,
          "fill": "#141414"
        },
        {
          "id": "subject",
          "kind": "image",
          "name": "商品主体",
          "width": 500,
          "height": 600,
          "asset_id": "22222222-2222-4222-8222-222222222222",
          "transform": {
            "x": 350.0,
            "y": 180.0,
            "scale_x": 0.8,
            "scale_y": 0.8,
            "rotation": -8.0
          },
          "opacity": 0.95,
          "visible": true,
          "locked": false,
          "source_hash": null,
          "text": null,
          "font_size": 24.0,
          "fill": "#141414"
        },
        {
          "id": "text-title",
          "kind": "text",
          "name": "标题",
          "width": 900,
          "height": 100,
          "asset_id": null,
          "transform": {
            "x": 150.0,
            "y": 60.0,
            "scale_x": 1.0,
            "scale_y": 1.0,
            "rotation": 0.0
          },
          "opacity": 1.0,
          "visible": true,
          "locked": false,
          "source_hash": null,
          "text": "秋季新品 · 轻装出发",
          "font_size": 48.0,
          "fill": "#141414"
        }
      ]
    },
    "current_asset_id": "11111111-1111-4111-8111-111111111111",
    "revision": 3
  }
}
```

### `edit_history.result`

保存操作后的状态，用于恢复画布。下面是相同素材上的图层移动：`current_asset_id` 不变，但 `document` 改变，默认 `revision` 从 3 递增到 4。**current_asset_id 不能代替完整画布文档。**

```jsonc
// 结果快照位于顶层，不是包在 after 属性中。
{
  "document": {
    "width": 1200,
    "height": 900,
    "layers": [
      {
        "id": "background",
        "kind": "image",
        "name": "背景",
        "width": 1200,
        "height": 900,
        "asset_id": "11111111-1111-4111-8111-111111111111",
        "transform": {
          "x": 0.0,
          "y": 0.0,
          "scale_x": 1.0,
          "scale_y": 1.0,
          "rotation": 0.0
        },
        "opacity": 1.0,
        "visible": true,
        "locked": true,
        "source_hash": null,
        "text": null,
        "font_size": 24.0,
        "fill": "#141414"
      },
      {
        "id": "subject",
        "kind": "image",
        "name": "商品主体",
        "width": 500,
        "height": 600,
        "asset_id": "22222222-2222-4222-8222-222222222222",
        "transform": {
          "x": 390.0,
          "y": 180.0,
          "scale_x": 0.8,
          "scale_y": 0.8,
          "rotation": -8.0
        },
        "opacity": 0.95,
        "visible": true,
        "locked": false,
        "source_hash": null,
        "text": null,
        "font_size": 24.0,
        "fill": "#141414"
      },
      {
        "id": "text-title",
        "kind": "text",
        "name": "标题",
        "width": 900,
        "height": 100,
        "asset_id": null,
        "transform": {
          "x": 150.0,
          "y": 60.0,
          "scale_x": 1.0,
          "scale_y": 1.0,
          "rotation": 0.0
        },
        "opacity": 1.0,
        "visible": true,
        "locked": false,
        "source_hash": null,
        "text": "秋季新品 · 轻装出发",
        "font_size": 48.0,
        "fill": "#141414"
      }
    ]
  },
  "current_asset_id": "11111111-1111-4111-8111-111111111111",
  "revision": 4
}
```

历史记录的 `action`、`seq`、`session_id` 等是普通数据库列，不属于上述 JSONB。`edit_sessions.history_seq` 指向当前撤销位置，历史实现保留最近 20 条记录，并在撤销后发生新操作时截断重做分支。

## 4. 执行计划：`agent_runs.plan`

这是数组，不是对象。示例为同一轮目标中的两个步骤：先移动主体，再调整不透明度。以下只表示步骤 1 已完成、步骤 2 尚未投递的中间状态，不表示这两个步骤已经全部执行完。

```jsonc
[
  {
    "id": "s1", // 步骤 ID，供 depends_on 引用
    "tool": "move_layer", // 注册工具名，不是任意自然语言
    "params": {
      "layer_id": "subject",
      "x": null,
      "y": null,
      "dx": 40.0,
      "dy": 0.0
    },
    "depends_on": [],
    "run_id": "33333333-3333-4333-8333-333333333333", // 逻辑引用 tool_runs.id，无数据库外键
    "status": "succeeded"
  },
  {
    "id": "s2",
    "tool": "set_layer_opacity",
    "params": {
      "layer_id": "subject",
      "opacity": 0.8
    },
    "depends_on": [
      "s1"
    ],
    "run_id": null, // 尚未创建或关联工具任务
    "status": "pending" // 计划步骤状态，不是工具任务状态枚举
  }
]
```

- 每步包含 `id / tool / params / depends_on / run_id / status`。当前单个计划最多 8 步。
- `depends_on` 中保存步骤 ID，不是任务 UUID；依赖完成后才投递后续步骤。
- 步骤状态比任务状态更多，包含 `pending / waiting / queued / running / succeeded / failed / canceled`。
- `agent_runs` 表自身的 `goal / reply / revision / status` 等是普通列，不属于 `plan`。
- JSON 内的 `run_id`、`asset_id` 都不是 ER 图中的数据库外键；不会自动触发级联删除。

## 5. 设计取舍

这种设计用关系表管理用户、素材归属、会话和任务，用 JSONB 保存画布与执行过程中的复合状态。优点是一次即可读取、替换整份画布，历史快照也直观；代价是图层级唯一性、跨 JSON 引用完整性和内部结构演进主要需要应用层维护。

## 源码索引

- `backend/app/models/`：六个 JSONB 列的声明。
- `backend/app/layers.py`：画布、图层、变换结构与默认值。
- `backend/app/edits/document.py`：移动、旋转、缩放与层级顺序。
- `backend/app/edits/render.py`：按文档合成图片。
- `backend/app/services/sessions.py`：快照、历史写入与恢复。
- `backend/app/agent/plan.py`：计划补全、校验与依赖调度。
- `backend/app/tools/canvas.py`：示例中的 move_layer / set_layer_opacity 参数与返回值。

仅校验示例结构与纯内存图层变更，未连接数据库、未运行图片模型或队列任务。
