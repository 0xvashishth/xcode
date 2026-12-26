import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { MotionGlobalConfig } from 'framer-motion';

// Make framer-motion animations resolve instantly so exit transitions do not keep nodes around.
MotionGlobalConfig.skipAnimations = true;

// ── Web Storage ──────────────────────────────────────────────
// Node ≥ 22 can expose its own `localStorage` global (experimental Web Storage,
// enabled by default on newer releases). Without `--localstorage-file` that
// getter returns undefined / throws, and because the key already exists on the
// global, vitest's jsdom environment does not overwrite it with jsdom's Storage.
// Make sure tests always get a working Storage, regardless of the Node version.
function createMemoryStorage() {
  const store = new Map();
  return {
    get length() {
      return store.size;
    },
    key: (i) => [...store.keys()][i] ?? null,
    getItem: (k) => (store.has(String(k)) ? store.get(String(k)) : null),
    setItem: (k, v) => store.set(String(k), String(v)),
    removeItem: (k) => store.delete(String(k)),
    clear: () => store.clear(),
  };
}

function ensureStorage(name) {
  let usable = false;
  try {
    usable = typeof globalThis[name]?.clear === 'function';
  } catch {
    usable = false;
  }
  if (usable) return;
  let replacement;
  try {
    replacement = document.defaultView?.[name];
  } catch {
    replacement = undefined;
  }
  if (typeof replacement?.clear !== 'function') replacement = createMemoryStorage();
  Object.defineProperty(globalThis, name, { value: replacement, configurable: true, writable: true });
}

ensureStorage('localStorage');
ensureStorage('sessionStorage');

// ── jsdom polyfills ──────────────────────────────────────────
class IntersectionObserverMock {
  constructor(callback) {
    this.callback = callback;
  }
  observe(target) {
    // Immediately report the element as visible so `whileInView` animations run.
    this.callback([{ isIntersecting: true, target, intersectionRatio: 1 }], this);
  }
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
globalThis.IntersectionObserver = IntersectionObserverMock;

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

window.matchMedia =
  window.matchMedia ||
  ((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));

window.scrollTo = vi.fn();
Element.prototype.scrollIntoView = vi.fn();

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
