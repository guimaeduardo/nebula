import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

const apiTarget = process.env.NEBULA_SERVER_URL ?? 'http://127.0.0.1:8787';
const apiProxy = {
  '/api': {
    target: apiTarget,
    changeOrigin: false
  }
};

export default defineConfig({
  plugins: [
    sveltekit({
      compilerOptions: {
        // Força o modo runes no projeto (o template oficial do Svelte 5 usa a mesma regra).
        runes: ({ filename }) =>
          filename.split(/[/\\]/).includes('node_modules') ? undefined : true
      },
      adapter: adapter({ fallback: 'index.html' })
    })
  ],
  server: {
    port: 5173,
    strictPort: true,
    proxy: apiProxy
  },
  preview: {
    port: 4173,
    strictPort: true,
    proxy: apiProxy
  }
});
