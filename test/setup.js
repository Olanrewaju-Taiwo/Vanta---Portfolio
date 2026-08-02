/**
 * test/setup.js
 *
 * jsdom is missing a handful of browser APIs the app uses for layout. Without
 * these the smoke test would fail on the environment rather than on the code,
 * which teaches everyone to distrust it.
 */

import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

if (!window.matchMedia) {
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
}

if (!window.ResizeObserver) {
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

if (!window.IntersectionObserver) {
  window.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() { return []; }
  };
}

if (!window.scrollTo) window.scrollTo = () => {};
if (!window.HTMLElement.prototype.scrollIntoView) {
  window.HTMLElement.prototype.scrollIntoView = () => {};
}

// Views should not be reaching the network during a render. Anything that does
// gets an empty, well-formed response rather than an unhandled rejection that
// surfaces as a confusing failure in an unrelated test.
if (!globalThis.fetch || !vi.isMockFunction(globalThis.fetch)) {
  globalThis.fetch = vi.fn(async () => new Response("{}", {
    status: 200,
    headers: { "Content-Type": "application/json" },
  }));
}

afterEach(() => cleanup());
