import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const backendTarget = (env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/api\/?$/, '');

  return {
    plugins: [react()],
    build: {
      rollupOptions: {
        output: {
          // Long-lived vendor chunks: cached across app releases and keeps the app chunk small.
          manualChunks: {
            'vendor-graph': ['reactflow', 'dagre'],
            'vendor-editor': ['@monaco-editor/react'],
          },
        },
      },
    },
    server: {
      port: 3000,
      proxy: {
        '/api': {
          target: backendTarget,
          changeOrigin: true,
        },
        '/health': {
          target: backendTarget,
          changeOrigin: true,
        },
      },
    },
  };
});
