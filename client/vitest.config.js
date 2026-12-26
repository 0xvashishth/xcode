import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const stub = (name) => path.resolve(__dirname, 'src/test/stubs', name);

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      // The Ace editor needs a real DOM/canvas; swap it for a textarea in tests.
      { find: 'react-ace', replacement: stub('react-ace.jsx') },
      { find: /^ace-builds\/.*/, replacement: stub('empty.js') },
    ],
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.test.{js,jsx}'],
    css: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      include: ['src/**/*.{js,jsx}'],
      exclude: ['src/main.jsx', 'src/test/**', 'src/**/*.test.{js,jsx}'],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
      },
    },
  },
});
