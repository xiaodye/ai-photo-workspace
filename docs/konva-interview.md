# Konva 项目面试准备

基于当前仓库源码整理，核对日期：2026-12-08。重点是讲清楚本项目做法、为什么这样做，以及能继续讨论的边界。代码片段为核心逻辑摘录或等价简化，不是完整组件。

## 先记住这段项目介绍

> 我们用 React 和 react-konva 实现图片编辑画布。图片、文字以及各自的位置、缩放、旋转，都保存在业务层的 LayerDocument 中；Konva 将文档渲染出来，并处理拖动、缩放、裁剪框和选区预览。视图的缩放平移单独存储，不改变最终图片。用户确认编辑后，通过工具接口更新服务端文档，再由返回的数据驱动画布。笔刷用于生成区域遮罩，后续消除、替换等操作再消费这个选区。

**准备顺序：**先掌握第 2～8 题，再看交互一致性、性能和边界题。裁剪、翻转、笔刷都绕不开坐标系。

## 1. 为什么使用 Konva？项目中的 Stage、Layer 和业务图层是什么关系？

**可以这样回答：**

Canvas 原生只提供绘图接口，编辑器还需要维护图形对象、命中检测、拖拽和变换。项目通过 react-konva 用 React 组件描述图形，业务上维护自己的文档结构，交互中使用 Konva 节点能力。

| 概念 | 本项目中的职责 |
| --- | --- |
| `Stage` | 可见编辑区域；统一应用视图平移和缩放，接收鼠标事件 |
| Konva `Layer` | 分隔背景、文档内容、裁剪控件、选区覆盖等绘制与交互职责 |
| `Group` | 组合节点或对控件应用统一变换，例如反向缩放选区编号 |
| 业务 `LayerDocument.layers` | 图片、文字的业务数据，保存素材引用和 transform |
| `KonvaImage`、`Text`、`Rect`、`Line` | 真正参与绘制的节点 |

**本项目一个业务图层不对应一个 Konva Layer。** `DocumentLayer` 在同一个 Konva Layer 中按顺序绘制多个图片、文字节点；业务数组后面的图层覆盖前面的图层。分层有开销，不应为每个图形都创建一个 Konva Layer。

**追问：为什么不直接保存 Stage 的 JSON？**

项目要让前端、后端和 Agent 共用编辑工具，因此保存独立的业务文档更合适。素材使用 `asset_id` 引用；图片元素、Transformer、裁剪框、视图缩放属于运行时状态，不应该混进最终文档。当前 `DocumentLayer` 实际渲染 image/text 两类，不要因为类型声明还包含 shape，就宣称已经支持完整矢量图形编辑。

**源码：** [CanvasStage](../client/src/components/editor/CanvasStage.tsx)、[文档类型](../client/src/api/sessions.ts)、[后端图层模型](../backend/app/layers.py)。

## 2. 画布缩放以后，怎么保证点选、笔刷和裁剪坐标正确？

**可以这样回答：**

我会区分三类坐标：Stage 容器中的指针坐标、文档像素坐标，以及发给选区接口的归一化坐标。视图变换只影响显示，业务操作必须回到文档坐标。

本项目的 Stage 只有平移和等比缩放。设视图位移为 `(tx, ty)`、倍率为 `s`：

```text
容器坐标 = 文档坐标 × s + 位移
文档 x = (pointerX - tx) / s
文档 y = (pointerY - ty) / s
归一化 x = 文档 x / 文档宽度
归一化 y = 文档 y / 文档高度
```

代码直接调用：

```ts
const pointer = stage.getRelativePointerPosition()
if (!pointer) return null
const x = pointer.x / canvas.width
const y = pointer.y / canvas.height
if (x < 0 || y < 0 || x > 1 || y > 1) return null
return { x, y }
```

这里取得的是 Stage 本地坐标，已消除 Stage 的视图变换；不能再除一遍视图倍率。`getPointerPosition()` 则用于需要容器坐标的场合，例如鼠标锚点缩放。

**举例：**文档 2000×1000，视图倍率 0.5、位移 `(100, 50)`，容器指针 `(600, 300)` 对应文档 `(1000, 500)`，传给选区接口就是 `(0.5, 0.5)`。

**追问：图片本身也旋转缩放了，直接取 Stage 相对坐标够吗？**

对于本项目“对整张合成画布生成选区”的业务够用；如果要编辑某个图片内部的局部像素，还要进入该图片的本地坐标系，即应用目标节点绝对变换的逆矩阵。文档坐标和单个素材坐标不能混用。

**源码：** [canvasPoint](../client/src/components/editor/CanvasStage.tsx#L124)。

## 3. 如何实现以鼠标位置为中心缩放，保证图片不漂移？

**可以这样回答：**

先确定鼠标下面的文档点，再调整缩放后的 Stage 位移，保证这个点仍落在同一个鼠标位置。

```ts
const ratio = nextScale / oldScale
const nextX = pointer.x - (pointer.x - oldX) * ratio
const nextY = pointer.y - (pointer.y - oldY) * ratio
```

例如旧倍率为 0.5、旧位移 x=100、鼠标 x=600，鼠标下的文档横坐标是 1000。倍率变为 1 时，新的位移必须是 -400，才能满足 `1000 × 1 - 400 = 600`。

项目将滚轮增量限制到一定范围后，通过 `Math.exp(-delta * gain)` 转成倍率，让触控板小幅输入和鼠标滚轮都有连续反馈。普通滚动平移，Ctrl/Meta + 滚动缩放；视图倍率限制在 0.05～8。

**追问：视图缩放和图层缩放有什么区别？**

视图缩放在 `useCanvasView` 中，改变 Stage 的显示，导出不受影响；图层缩放写入 `layer.transform`，会改变最终输出。不能把 Stage 的倍率乘到持久化图层缩放里。

**源码：** [zoomBy / zoomByWheel](../client/src/stores/canvasView.ts#L194)、[Stage 事件](../client/src/components/editor/CanvasStage.tsx)。

## 4. 项目中的裁剪具体怎么实现？

**可以这样回答：**

裁剪分成选择范围和提交文档变更两个阶段。前端用一个可拖动的 Rect 加 Transformer 表示裁剪框，周围画四块半透明 Rect 遮罩。裁剪框保存在文档像素坐标中，确认时归一化，再调用 `crop_canvas`。

交互流程：

1. 打开裁剪模式，关闭选区、对比等冲突模式。
2. 自由模式按画布两侧各留 8% 边距初始化；比例模式生成居中的最大适配框。
3. 拖动时更新 x/y，并将矩形限制在画布内。
4. 缩放时将节点的 scale 折算到 width/height，再重置节点 scale。
5. 点击确认，发送 `{ x/W, y/H, width/W, height/H }`。
6. 后端将归一化值转回像素、取整并检查边界及最小尺寸。
7. 后端更新画布尺寸，所有图层减去裁剪起点；前端根据新文档重新渲染。

**本项目裁剪的是画布范围，原始素材仍然保留。** 图片实际显示和合成时按新画布边界裁掉越界部分。

```py
for layer in doc.layers:
    layer.transform.x -= crop_x
    layer.transform.y -= crop_y

doc.width = crop_width
doc.height = crop_height
```

**举例：**从 `(100, 50)` 开始裁出 800×600，新画布就是 800×600；原来位于 `(120, 80)` 的图层变成 `(20, 30)`。这样保留了裁剪区域内部的相对位置。

**追问：为什么不是 Konva Image 的 crop 属性？**

`Image.crop` 用于指定单个图片节点取哪部分源图。本项目是整个文档画布裁剪，要同步处理多个图层和最终导出，所以采用修改文档尺寸、平移图层、边界裁切的方式。

**追问：裁剪后图层出现负坐标是不是错误？**

不一定。图层可以部分位于画布外，绘制时只显示与画布相交的部分。负坐标不等于文档无效，也不意味着需要删除该素材。

**源码：** [CropLayer / clampRect](../client/src/components/editor/CanvasStage.tsx#L1110)、[confirmCrop](../client/src/components/editor/EditorToolbar.tsx#L86)、[fitCrop](../client/src/stores/editorUi.ts#L123)、[后端 crop](../backend/app/edits/document.py#L145)。

## 5. Transformer 为什么改了大小，width/height 却没变？

**可以这样回答：**

Transformer 默认通过修改节点 `scaleX/scaleY` 来缩放，节点本身的 width/height 不会因此自动改掉。裁剪业务需要一个明确的矩形尺寸，所以在 `onTransform` 中把缩放折算到宽高，再清掉缩放：

```ts
const next = {
  x: node.x(),
  y: node.y(),
  width: Math.max(32, node.width() * node.scaleX()),
  height: Math.max(32, node.height() * node.scaleY()),
}
const clamped = clampRect(next, canvas)
onChange(clamped)
node.setAttrs({ ...clamped, scaleX: 1, scaleY: 1 })
```

裁剪框关闭旋转和翻转，固定比例模式通过 `keepRatio` 约束；通过 ref 取得 Rect 后，执行 `transformer.nodes([node])` 绑定。

**追问：为什么更新 state 后还手动重置 node？**

用户继续向边界外拖动时，clamp 后的业务值可能和上一帧完全一样，不能依赖 props 一定发生有效更新。项目会同步将节点放回合法位置，防止画面中的节点和状态不一致。

**追问：所有缩放都应该重置 scale 吗？**

不应该。裁剪框选择的是尺寸，所以折算成宽高；图片、文字图层的缩放就是业务属性，项目保留并提交缩放值。要看数据模型，不应机械套用。

**高频细节：** `boundBoxFunc` 使用绝对坐标，而文档最小尺寸使用文档像素。当前裁剪代码在 `boundBoxFunc` 中直接比较 32，不能据此宣称“任何视图倍率下最小尺寸都严格一致”；第 16 题会说明这个边界。

**源码：** [CropLayer](../client/src/components/editor/CanvasStage.tsx#L1110)、[LayerScaler](../client/src/components/editor/CanvasStage.tsx#L974)。

## 6. 水平翻转、垂直翻转怎么做？为什么翻转后不会跑位置？

**可以这样回答：**

项目把翻转编码在缩放值的正负号里。水平翻转令 `scale_x *= -1`，垂直翻转令 `scale_y *= -1`；连续翻转两次自然恢复。

难点是变换原点。项目中的 transform.x/y 表示**未缩放框左上角**，渲染时转成中心定位：

```tsx
<KonvaImage
  x={transform.x + layer.width / 2}
  y={transform.y + layer.height / 2}
  offsetX={layer.width / 2}
  offsetY={layer.height / 2}
  width={layer.width}
  height={layer.height}
  scaleX={scaleX}
  scaleY={scaleY}
  rotation={transform.rotation}
/>
```

这样缩放、旋转、翻转都围绕中心进行，改变缩放符号不会移动中心。如果围绕左上角翻转，图形会延伸到原点另一侧，通常还需要补偿位置。

**举例：**图层 x=100、宽度=200，中心 x=200。scaleX 从 1 变为 -1 后，左右边界仍然是 100 和 300，只是内容镜像。

**追问：翻转以后再拖角缩放，会不会被翻回来？**

项目将“倍率大小”和“方向符号”分开。前端 `layerScale` 保留原来的符号，缩放提交正的幅度；后端 `_with_sign` 也保留已有方向。例如 -1 改为 2 倍后，最终应是 -2，而不是 +2。

**追问：图层已经旋转，水平翻转是相对屏幕还是图层？**

这里改变的是图层本地轴的缩放符号。旋转后，本地轴不一定和屏幕横纵轴重合；如要支持沿画布轴镜像，应另外定义并计算变换，不能把两种语义混为一谈。

**源码：** [layerPoint / layerScale](../client/src/components/editor/CanvasStage.tsx#L797)、[ImageLayer](../client/src/components/editor/CanvasStage.tsx#L682)、[后端 flip / scale](../backend/app/edits/document.py#L11)、[后端合成](../backend/app/edits/render.py#L76)。

## 7. 项目中的笔刷是怎么实现的？

**可以这样回答：**

这个笔刷的业务是区域选择。前端记录归一化轨迹，Konva Line 提供即时预览，松手后将轨迹交给后端栅格化成选区遮罩；之后消除、替换等操作使用遮罩限定范围。

完整链路：

```text
Stage 按下 → 转文档坐标并归一化 → stroke.start
Stage 移动 → stroke.move 追加轨迹 → SelectionOverlay 绘制 Line
Stage 松手 → stroke.end → useSelection.addStroke
→ 选区接口 → rasterize_strokes → 返回遮罩素材
→ 遮罩图片加载完成 → 清理临时轨迹预览
```

`useSelectStroke` 用 ref 保存 drawing 状态与当前点数组，用 state 保存渲染用 draft。只有绘制中才追加点，少于两个点的笔画被丢弃；每次移动更新本地预览，网络请求在松手后提交。

预览关键参数：

```tsx
<Line
  points={draft.flatMap(p => [p.x * width, p.y * height])}
  closed={draft.length > 2}
  fill={draft.length > 2 ? '#64866c' : undefined}
  stroke="#64866c"
  strokeWidth={brushWidth(document)}
  lineCap="round"
  lineJoin="round"
  opacity={0.45}
  listening={false}
/>
```

超过两个点就闭合填充，形成圈选区域；短笔画展示成线带。后端对应使用 polygon 填充内部、line 覆盖轨迹，并在采样点补圆点，尽量避免笔画接缝。

**追问：是否每次 mousemove 都请求后端？**

没有。移动只更新轨迹和预览，一笔结束才请求。将本地高频反馈与服务端选区生成分开，能避免请求洪泛，也减少延迟对手感的影响。

**追问：能说自己实现了自由画笔和橡皮擦吗？**

当前应该说实现了“选区笔刷”。本项目这条路径没有把涂抹作为新的彩色绘画图层，也没有实现橡皮擦扣除选区；橡皮擦是可以讨论的扩展方向，不能当作已完成功能。

**源码：** [Stage 鼠标事件](../client/src/components/editor/CanvasStage.tsx)、[useSelectStroke](../client/src/hooks/useSelectStroke.ts)、[SelectionOverlay](../client/src/components/editor/SelectionOverlay.tsx)、[rasterize_strokes](../backend/app/edits/mask.py#L32)。

## 8. 笔刷宽度、遮罩和前端预览怎么保持一致？

**可以这样回答：**

轨迹都使用相对于文档宽高的归一化坐标，笔刷粗细都使用文档短边的 3%。前后端按照同一个约定计算，避免预览时选中了、实际处理时却漏掉一圈。

```text
前端线宽 = max(2, min(W, H) × 0.03)
后端线宽 = max(2, int(min(W, H) × radius))
radius = 0.03
```

虽然常量和参数名称包含 radius，但当前实现拿这个值计算的是**整条笔画宽度**，后端补圆点时才除以 2。面试时以代码实际含义为准，不要再额外乘二。前端浮点绘制、后端整数栅格化及闭合描边存在差异，因此应说“共享几何约定”，不能保证逐像素完全一致。

这个笔刷的粗细随文档缩放显示：缩放视图会让笔迹在屏幕上相应变粗或变细。选区编号、部分交互手柄则通过 `1 / viewScale` 补偿，保持屏幕上的尺寸。

**追问：为什么松手后不立即清掉轨迹？**

服务端返回遮罩引用到浏览器真正加载出图片之间有间隔。项目保留 pending draft，等 `SelectionOverlay` 确认当前 mask URL 对应的图片加载完成，再调用 `settle` 清理预览，避免选区中间消失一帧。

**源码：** [brushWidth](../client/src/lib/brush.ts)、[SelectionOverlay](../client/src/components/editor/SelectionOverlay.tsx)、[后端笔刷](../backend/app/edits/mask.py)、[useSelection](../client/src/hooks/useSelection.ts)。

## 9. 怎么避免拖图层时把整个画布一起拖走？

**可以这样回答：**

这有两个层面：模式互斥和事件互斥。

模式层面，裁剪、选区、前后对比会关闭冲突的图层交互。普通编辑中，选中的图层可拖动，空白区域可以拖动画布。

事件层面，图层鼠标按下时设置 `event.cancelBubble = true`，可移动图层临时禁用 Stage 的 draggable。拖动开始时再通过 `holdingStage` 维持互斥，结束后恢复 Stage；Stage 的拖动处理也检查 `event.target === stage`，避免误处理子节点事件。

**追问：只 stopPropagation 就够了吗？**

不能只盯着冒泡，还需要协调节点与父 Stage 的拖动能力。项目同时处理冒泡、draggable 和交互状态。拖动产生的后续 click 也会被 `dragged` 标记过滤，避免误当一次普通点击。

**追问：locked 是否代表完全不能操作？**

当前锁定值直接用于阻止图层拖动。`LayerScaler` 的挂载条件没有检查 locked，不应宣称锁定已经禁止所有变换。

**源码：** [useLayerInteract](../client/src/components/editor/CanvasStage.tsx#L849)、[editorUi 模式切换](../client/src/stores/editorUi.ts)。

## 10. 拖动或缩放结束后，服务端还没返回，怎么防止图层闪回？

**可以这样回答：**

交互时 Konva 节点已经移动，但持久化文档仍是旧值。如果直接恢复用旧文档渲染，就可能闪回。所以项目在请求期间暂存交互结果，等服务端文档追上再解除。

| 场景 | 当前项目的临时状态 |
| --- | --- |
| 拖动图层 | `drop` 暂存松手位置，文档位置追上后清除 |
| 拖角缩放 | `pinned` 一起暂存倍率和位置，结合 transform 指纹判断服务端回写 |
| 属性面板调整 | `layerPreview` 保存临时属性，按预览优先级渲染 |
| 选区生成 | `pending draft` 保留轨迹直到遮罩图片可显示 |

拖角会同时改变倍率和中心位置，因此项目在同一个 `scale_layer` 请求中提交 `scale_x / scale_y / x / y`，避免大小正确但位置跳动，也让一次历史可以整体撤销。

**追问：这是完整的乐观更新吗？**

这是本地交互结果的暂存与服务端对齐。当前 Canvas 组件没有接收专门的提交失败回调来统一清除 drop/pinned；失败回滚和重试语义仍可完善，不能说已经覆盖所有失败情况。

**源码：** [DocumentLayer](../client/src/components/editor/CanvasStage.tsx#L434)、[layerPoint](../client/src/components/editor/CanvasStage.tsx#L797)、[LayerScaler](../client/src/components/editor/CanvasStage.tsx#L974)、[EditorPage 回调](../client/src/pages/EditorPage.tsx#L170)。

## 11. 撤销重做怎么做？为什么选区要单独处理？

**可以这样回答：**

项目区分了文档编辑历史和临时选区历史。移动、翻转、裁剪会影响正式文档，后端保存会话快照；选区是接下来编辑使用的输入，在前端维护独立历史，撤销时向后端重放输入。

选区历史用 `past / current / future` 保存：提交新操作时将 current 入 past，并清空 future；撤销把 current 入 future，再从 past 取上一态；重做则相反。

选区重放的当前实现是：清空服务端选区，将记录拆为 points 和 strokes，先批量重放点选，再重放笔画。它不是按原始时间顺序逐条调用；后端笔画可以与已有选区做并集。

快捷键优先撤销选区，有选区历史就先处理选区，否则撤销会话文档。文档 revision 改变时清理旧选区和本地历史，防止拿上一张画布的遮罩继续编辑。

**追问：撤销是否需要保存每次 Stage 截图？**

当前项目不靠截图恢复。文档历史恢复业务数据；选区历史保存输入点和轨迹。只保存截图无法恢复可编辑的图层结构。

**追问：归一化坐标是不是让旧选区自动适配新画布？**

不是。归一化解决坐标传输，revision 解决选区属于哪一版画布，两者职责不同。裁剪后即使能够把旧点映射到新尺寸，其业务含义也可能已经变化。

**源码：** [selectionHistory](../client/src/lib/selectionHistory.ts)、[useSelection](../client/src/hooks/useSelection.ts)、[快捷键](../client/src/pages/EditorPage.tsx)、[后端选区版本检查](../backend/app/services/selections.py)、[会话 undo/redo](../backend/app/services/sessions.py#L352)。

## 12. 前后对比的拖动分割线怎么实现？

**可以这样回答：**

同一个 Stage 下渲染两份文档：上一版只显示分割线左侧，当前版只显示右侧。分割比例 `compareAt` 是 0～1，分割线的文档横坐标为 `document.width * compareAt`，两份文档分别使用互补的 clip 范围。

拖动手柄时读取 Stage 相对指针位置，将 x 限制在 `[0, width]`，再除以 width 得到新比例。手柄 Group 使用 `1 / scale` 抵消 Stage 缩放，保持点击面积。计算分割点取 Stage 坐标，不取已经反向缩放的手柄局部坐标，避免额外混入一层变换。

**追问：这是裁剪图片吗？**

这里的 clip 只是前后对比的显示范围，不修改 LayerDocument，也不改变导出。不要和第 4 题的文档裁剪混用。

**源码：** [CanvasStage 对比渲染](../client/src/components/editor/CanvasStage.tsx)、[CompareDivider](../client/src/components/editor/CanvasStage.tsx#L1036)。

## 13. Canvas 编辑器有哪些性能优化？项目实际做了哪些？

**可以这样回答：**

项目主要从交互命中、位图处理、资源加载三个方向减少开销。

| 已有措施 | 解决的问题 |
| --- | --- |
| 背景、选区覆盖等 `listening={false}` | 减少不需要的命中检测，避免覆盖层截获操作 |
| 图片缓存上限 16 项 | 复用已加载图片，限制缓存条目数量 |
| 滤镜启用前 `node.cache()` | 满足滤镜的位图处理要求 |
| 滤镜预览使用 `pixelRatio: 0.6` | 降低预览缓存像素量，以精度换响应速度 |
| `useMemo` 保持 filters 数组引用 | 降低仅平移缩放时不必要的滤镜更新 |
| 换图前预加载，旧画面保留 | 避免切图空白；配合淡出改善视觉连续性 |
| `canvasStamp` 不使用签名 URL | 避免 URL 刷新被误判成换了一张图 |
| 一笔结束才提交选区请求 | 避免每次移动都产生网络请求 |

滤镜当前只在图片被标为可安全读取像素时启用；低分辨率滤镜缓存是实时预览策略，最终服务端导出仍按文档处理。预加载旧画面和 180ms 淡出主要改善感知体验，不应直接等同于计算性能提升。缓存 16 项限制的是数量，不是精确的显存或内存字节数。

**追问：笔刷点很多，代码已经做了节流吗？**

当前 `move` 每次复制点数组并 setState，没有距离抽稀或 requestAnimationFrame 合帧。这是可改进项，不是既有能力。可先以最小距离过滤密集采样，再将显示更新合并到每个动画帧；提交时还要保证最后一点进入结果。是否需要 Web Worker 应通过性能测量决定。

**源码：** [ImageLayer](../client/src/components/editor/CanvasStage.tsx#L682)、[useCanvasImage](../client/src/hooks/useCanvasImage.ts)、[useHeldCanvas](../client/src/hooks/useHeldCanvas.ts)、[useSelectStroke](../client/src/hooks/useSelectStroke.ts)。

## 14. 图片能在画布上显示，为什么加滤镜或者导出可能失败？

**可以这样回答：**

图片能绘制不等于画布允许读取它的像素。跨域图片缺少允许当前页面访问的 CORS 响应时，画布像素读取或浏览器导出可能被安全机制阻止；实时滤镜需要读取像素，也会受影响。

项目加载图片时先设置 `crossOrigin='anonymous'`，再设置 src。服务端也必须返回合适的跨域响应，只有客户端设置属性不够。如果可读模式加载失败，会降级为普通图片加载，标为 `safe: false`，用于基础显示；`ImageLayer` 根据 safe 决定是否启用滤镜。

**追问：图片显示失败和画布污染是一回事吗？**

不是。一个是资源是否加载成功，另一个是绘制后是否可以安全读取像素。要结合图片请求、服务端跨域响应和加载模式判断。safe 是项目加载流程的标记，不是对浏览器安全机制的绕过。

**追问：项目导出直接调用 Stage.toDataURL 吗？**

当前正式导出走服务端接口，按业务文档合成。不能把编辑器视图的缩放、裁剪手柄、选区覆盖和辅助线一起导出。讨论前端导出扩展时才需要额外考虑导出区域、pixelRatio 和所有素材的可读性。

**源码：** [图片加载与降级](../client/src/hooks/useCanvasImage.ts)、[前端导出接口](../client/src/api/sessions.ts)、[后端导出](../backend/app/services/exports.py)、[flatten / _place](../backend/app/edits/render.py)。

## 15. Canvas 文字为什么覆盖一个 textarea 来编辑？

**可以这样回答：**

Konva Text 负责画文字，但本项目将实际输入交给 DOM textarea，这样可以使用浏览器输入、中文输入法和文本选择能力。双击文字后隐藏原来的画布文字，将 textarea 放到容器相应位置；完成后提交 `set_layer_text`。

定位用文档位置乘 Stage 倍率再加 Stage 位移；大小和字号结合图层倍率与视图倍率。失焦或 Enter 提交，Shift+Enter 换行，Esc 取消，`done` ref 防止 Enter 后失焦重复提交。

**追问：DOM 文字和 Canvas 能保证任何变换下都完全重合吗？**

不能这样承诺。当前 textarea 用 scale_x 的绝对值统一算尺寸，负缩放不会对 textarea 做镜像；对于旋转后定位、非等比缩放、中文输入法组合期间的 Enter，还需要专项检查。复杂情况可以用目标节点的绝对变换来统一 DOM 覆盖定位，并处理 composition 事件。

**源码：** [TextLayer / TextEditor](../client/src/components/editor/CanvasStage.tsx#L548)。

## 16. 如果继续完善这个编辑器，你会先检查哪些边界？

**可以这样回答：**

我会优先验证会导致编辑结果错误、交互卡住或状态无法恢复的情况，再根据测量优化性能。下面是源码中值得继续核验的边界；它们是改进方向，并不代表本次已经复现或修复。

| 边界 | 当前实现与后续检查 |
| --- | --- |
| 不同视图倍率下的最小尺寸 | Transformer boundBoxFunc 是绝对坐标，代码部分阈值按文档尺寸给出；应统一比较空间，并实测 0.25 / 1 / 2 倍 |
| 固定比例裁剪靠近边界 | keepRatio 后又分别夹取宽高，可能改变比例；如要严格约束，应按同一比例因子收缩并处理锚点位置 |
| 笔刷按住后移出 Stage 再松手 | 当前笔刷使用 Stage mouse 事件，未看到 pointer capture 或统一窗口松手结算，应补充验证丢失 mouseup 的情况 |
| 触屏与手写笔 | 笔刷主路径没有完整的 pointer/touch 事件处理，不能宣称已支持触控笔压感和多指交互 |
| 请求失败 | Toast 已提示错误，但本地 drop/pinned、笔刷 pending 还需要明确的失败清理或回滚路径 |
| 旋转、翻转、非等比缩放组合 | 文档支持两个轴的缩放，当前前端 layerScale 采用共同幅度；不应宣称任意非等比变换都能完整保真编辑 |
| 锁定图层的缩放 | 当前只明确阻止拖动，Transformer 条件没有统一检查 locked |
| 高频长笔画 | 每次复制轨迹并触发渲染，可评估距离抽稀、合帧和轨迹简化 |

**可口述的验证例子：**

- 在不同倍率及平移后，笔刷同一个物体，遮罩应落在相同文档区域。
- 图片翻转后再缩放、移动，方向与中心位置应保持符合预期。
- 从画布边缘裁剪，确认内部图层相对位置正确，撤销可恢复文档。
- 遮罩接口变慢时，临时选区应持续显示；接口失败后能继续操作。
- 指针移出画布、加载旧请求晚返回时，不能污染当前交互状态。

## 面试前的口述自测

| 面试官问 | 先说这一句，再展开 |
| --- | --- |
| 裁剪怎么做？ | Rect + Transformer 选范围，确认后改画布尺寸并平移图层 |
| 翻转怎么做？ | 对某个轴的缩放取反，中心 offset 保证原位翻转 |
| 笔刷怎么做？ | 记录归一化轨迹，本地预览，松手后生成区域遮罩 |
| 缩放后坐标怎么处理？ | 消除 Stage 变换回到文档坐标，再按需要归一化 |
| 为什么 Transformer 的 width 不变？ | 它修改 scale；裁剪框再把 scale 折算进宽高 |
| 为什么图层提交后不闪回？ | 暂存落点或倍率与位置，等待服务端文档追上 |
| 怎么讲性能优化？ | 关闭无用命中、合理缓存、低精度预览、减少高频请求 |
| 能讲哪些不足？ | 坐标阈值、固定比例边界、丢失松手事件、失败回滚和采样开销 |

## API 核对依据

本次通过 Context7 先解析库，再查询 `/konvajs/site` 的 Transformer 行为和负缩放与 offset 的关系。文档要点是：Transformer 修改 scale 而非节点宽高；boundBoxFunc 使用绝对坐标；负缩放围绕节点原点生效，offset 用于调整原点。

- [官方 Transformer API](https://konvajs.org/api/Konva.Transformer.html)
- [官方相对指针坐标示例](https://konvajs.org/docs/sandbox/Relative_Pointer_Position.html)
- [官方镜像示例](https://konvajs.org/docs/sandbox/Mirror_Canvas_Shape.html)
- [官方 Position vs Offset](https://konvajs.org/docs/posts/Position_vs_Offset.html)

本次仅整理学习文档，没有修改运行代码，也没有执行应用运行验证。
