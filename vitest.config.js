/**
 * vitest.config.js
 *
 * Separate from vite.config.js so the dev-server proxy and build settings stay
 * out of the test run. The React plugin is still needed here — the tests render
 * JSX components.
 */

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./test/setup.js"],
    include: ["test/**/*.test.{js,jsx}"],
    // A view that hangs is a failure worth surfacing quickly.
    testTimeout: 15000,
  },
});
