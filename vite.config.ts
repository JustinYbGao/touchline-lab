import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { aiPlugin } from './server/plugin.ts';
import { loadServerSettings } from './server/local-env.ts';

export default defineConfig(({ mode, isSsrBuild }) => {
  const { apiKey, modes } = loadServerSettings(mode, process.cwd());
  // The server bundle must not duplicate public/ (fonts, images, data); the client build already carries it.
  return { plugins: [react(), aiPlugin(apiKey, modes)], build: { copyPublicDir: !isSsrBuild }, server: { host: '127.0.0.1', port: 5173, strictPort: true },
    preview: { host: '127.0.0.1' }, test: { exclude: ['node_modules/**', 'tests/e2e/**'] } };
});
