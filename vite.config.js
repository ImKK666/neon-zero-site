import { defineConfig } from 'vite'

export default defineConfig(({ command }) => ({
  // GitHub Pages 项目站点位于 /neon-zero-site/ 子路径；本地 dev 仍从 / 起
  base: command === 'build' ? '/neon-zero-site/' : '/',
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
