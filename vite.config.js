import { defineConfig } from 'vite'

export default defineConfig(({ command }) => ({
  // 自定义域名 vibemkr.cv 在根路径；相对 base 让 vibemkr.cv 与 github.io 子路径都能跑，本地 dev 仍从 / 起
  base: command === 'build' ? './' : '/',
  root: '.',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
  },
  server: {
    port: 5177,
    open: false,
  },
}))
