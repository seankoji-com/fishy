/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { serviceWorker } from './sw/plugin.mjs';

export default defineConfig({
  // Served from the root of fishy.seankoji.com.
  base: '/',
  // Writes dist/sw.js, so the game installs and plays offline.
  plugins: [serviceWorker()],
  build: {
    outDir: 'dist',
    target: 'es2022',
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
