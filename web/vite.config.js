import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// @shared points at server code that runs in both places (the newspaper splitter).
const shared = fileURLToPath(new URL('../server/src/upload', import.meta.url));
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@shared': shared } },
  server: { port: 5173, fs: { allow: ['..'] }, proxy: { '/api': 'http://localhost:8787' } },
  build: { chunkSizeWarningLimit: 1500 },
});
