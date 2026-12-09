import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const host = process.env.TAURI_DEV_HOST;
const BRIDGE_TARGET =
  process.env.HERMES_OFFICE_3D_BRIDGE_URL ||
  process.env.HERMES_LABS_BRIDGE_URL ||
  'http://127.0.0.1:4789';

const bridgeProxy = {
  '/api': {
    target: BRIDGE_TARGET,
    changeOrigin: true,
  },
};

// Static hosts (GitHub Pages project sites) need a sub-path base; desktop builds keep '/'.
const BASE_PATH = process.env.VITE_BASE || '/';

export default defineConfig({
  base: BASE_PATH,
  plugins: [react()],
  clearScreen: false,
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'lucide-react'],
          'three-core': ['three'],
          'r3f-vendor': ['@react-three/fiber', '@react-three/drei'],
        },
      },
    },
  },
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: 'ws',
          host,
          port: 1421,
        }
      : undefined,
    proxy: bridgeProxy,
    allowedHosts: ['.ts.net', '.tailscale.net', 'localhost', '127.0.0.1'],
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  preview: {
    port: 4173,
    strictPort: true,
    allowedHosts: ['.ts.net', '.tailscale.net', 'localhost', '127.0.0.1'],
    proxy: bridgeProxy,
  },
});
