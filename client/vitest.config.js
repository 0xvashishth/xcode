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
      // Monaco needs a real DOM/canvas/workers; swap it for a textarea-backed double in tests.
      { find: '@monaco-editor/react', replacement: stub('monaco-react.jsx') },
      { find: /^.*lib\/monaco\/index\.js$/, replacement: stub('empty.js') },
      { find: /^monaco-editor(\/.*)?$/, replacement: stub('empty.js') },
      // Real-time collaboration: the CRDT (yjs) is real, the transport/editor glue is stubbed.
      { find: 'y-websocket', replacement: stub('y-websocket.js') },
      { find: 'y-monaco', replacement: stub('y-monaco.js') },
    ],
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    // Pages that lazy-load Monaco-backed routes can take a while under coverage instrumentation.
    testTimeout: 20000,
    hookTimeout: 20000,
    include: ['src/**/*.test.{js,jsx}'],
    css: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      include: ['src/**/*.{js,jsx}'],
      exclude: ['src/main.jsx', 'src/test/**', 'src/**/*.test.{js,jsx}', 'src/lib/monaco/index.js'],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
      },
    },
  },
});
