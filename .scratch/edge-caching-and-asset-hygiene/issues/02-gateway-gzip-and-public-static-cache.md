# 02: 同源网关回源 gzip 压缩与公共无哈希静态文件缓存

**What to build:** 优化同源反向代理网关的回源传输体积与辅助静态资源缓存：在网关层为纯文本、样式表、脚本、JSON、SVG 与 XML 响应开启 `gzip` 压缩（包含 `Vary: Accept-Encoding`、代理响应压缩、合理压缩等级与最小压缩阈值），并在 SSE 实时事件流路由中显式关闭 `gzip` 压缩以保持流式推送零缓冲、零延迟；为主题初始化脚本与各类站点图标配置 1 小时公共缓存（`Cache-Control: public, max-age=3600`），同时保持打包后的带哈希资源原有的 1 年不可变强缓存不变、HTML 页面继续不附加强缓存。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] 通过同源网关请求超过压缩阈值的脚本、样式表、HTML 页面及 JSON 接口（携带 `Accept-Encoding: gzip`）时，响应头包含 `Content-Encoding: gzip` 与 `Vary: Accept-Encoding`
- [ ] 实时事件流接口在携带 `Accept-Encoding: gzip` 时保持不压缩（无 `Content-Encoding: gzip`）且无代理缓冲，流式推送实时到达无延迟
- [ ] 主题初始化脚本与各类站点图标经由网关返回 `Cache-Control: public, max-age=3600`，且均正常返回 200
- [ ] 打包后的带哈希脚本与样式表继续保持 `Cache-Control: public, max-age=31536000, immutable`，首页与认证页 HTML 继续不附加强缓存头
- [ ] Docker Compose 部署配置校验与本地容器网关端到端实测通过
