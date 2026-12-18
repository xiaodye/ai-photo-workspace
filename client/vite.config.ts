import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// 前端与后端通过 devProxy 保持同源，httpOnly Cookie 与 SSE 因此无需任何跨源配置。
// Nitro v3 开发中间件优先于 Vite 内置 server.proxy 拦截无后缀路径，因此需在 nitro.devProxy 中声明代理。
export default defineConfig({
  plugins: [
    tanstackStart(),
    nitro({
      devProxy: {
        '/api/**': { target: 'http://localhost:7302', changeOrigin: true },
        '/events/**': { target: 'http://localhost:7302', changeOrigin: true, proxyTimeout: 0 },
      },
    }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    // 显式绑定 IPv4 回环，否则 Vite 只监听 ::1，127.0.0.1 直连会被拒绝
    host: '127.0.0.1',
    port: 7301,
    strictPort: true,
  },
})
