import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig(({ command }) => {
  return {
    // GitHub Pages 项目站点挂在 /YI-SHENG/ 子路径下，资源必须用相对 base，
    // 否则构建后去站点根找 /assets → 404 白屏
    base: '/YI-SHENG/',
    plugins: [vue(), tailwindcss()],
    build: {
      // 图片内联（2026-12-07）：公开站访问 GitHub Pages 时独立图片请求易失败，
      // 把 <200KB 的图片转 base64 内联进 JS，零额外请求、永不 404
      assetsInlineLimit: 200 * 1024
    },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        // build(GitHub Pages公开站)用脱敏演示数据；dev(本地)用真实钉钉数据
        '@dir-data': fileURLToPath(new URL(
          command === 'build' ? './src/data/directory.demo.json' : './src/data/directory.json',
          import.meta.url
        )),
      },
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
