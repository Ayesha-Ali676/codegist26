import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'build',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    fs: {
      // Allow importing shared fixtures from ../../src/shared/fixtures
      allow: ['../..'],
    },
  },
});
