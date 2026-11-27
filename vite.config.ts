import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  build: {
    // Safari 15+ (iOS 15+), Chrome/Edge/Firefox recentes
    target: ['es2020', 'safari15', 'chrome100', 'firefox100', 'edge100'],
  },
});
