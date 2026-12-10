import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 各页面从本地数据服务读取记录，入口位于 src/api/local-service.ts。
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    // 关掉自动打开页面：起服务时只打印地址，不拉起浏览器
    open: false,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    // 目标浏览器均为原生支持 modulepreload 的现代内核，无需注入 polyfill。
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: { app: 'index.html', desk: 'desk.html' },
      output: {
        manualChunks(id: string) {
          if (!id.includes('node_modules')) {
            // 示例种子体量最大且仅工作台数据链路需要，独立成块，不进首屏外壳。
            if (id.includes('/src/data/seed.ts')) return 'seed'
            // 模块元数据独立成块，概览页只取它而不连带工作台服务。
            if (id.includes('/src/data/modules.ts')) return 'workbench-meta'
            return undefined
          }
          if (id.includes('vue-router') || id.includes('/vue/') || id.includes('@vue')) {
            return 'vendor-vue'
          }
          return undefined
        },
      },
    },
    sourcemap: false,
  },
})
