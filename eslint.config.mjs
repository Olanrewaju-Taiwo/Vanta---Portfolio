/**
 * eslint.config.mjs
 *
 * The rules here are deliberately narrow. This is not a style linter — Vanta
 * has no house style to enforce and a wall of formatting complaints would just
 * train everyone to ignore the output.
 *
 * It exists for one specific failure: a reference to a name that does not
 * exist. Vite compiles that perfectly happily, because Rollup resolves imports
 * rather than free identifiers, so `no-undef` is the only thing standing
 * between a typo in a render body and a blank page in production. That has
 * happened twice — once as a temporal dead zone in App.jsx, once as a stray
 * `scored` in the Due Diligence summary strip.
 *
 * Run with `npm run lint`.
 */

import js from "@eslint/js";
import globals from "globals";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";

export default [
  {
    ignores: [
      "dist/**",
      "node_modules/**",
      "convex/_generated/**", // machine-written
      "public/**",
    ],
  },

  // ── Browser code ────────────────────────────────────────────────────────────
  {
    files: ["src/**/*.{js,jsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: { ...globals.browser },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { react, "react-hooks": reactHooks },
    settings: { react: { version: "18.2" } },
    rules: {
      ...js.configs.recommended.rules,

      // The rules that catch a page-blanking bug.
      "no-undef": "error",
      // A hook called conditionally throws at runtime, not build time — the
      // same class of failure as the two above. The codebase already carries
      // eslint-disable comments for exhaustive-deps, so the plugin has to be
      // loaded for those to resolve at all.
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      "react/jsx-no-undef": "error",       // <Foo /> with no Foo in scope
      "react/jsx-uses-vars": "error",      // stops JSX-only imports reading as unused
      "no-const-assign": "error",
      "no-dupe-keys": "error",
      "no-dupe-args": "error",
      "no-obj-calls": "error",
      "no-unreachable": "error",
      "use-isnan": "error",

      // Noise at this stage in the project's life. Unused variables are worth
      // knowing about but should not be able to fail a run, and empty catch
      // blocks are used deliberately for best-effort work.
      "no-unused-vars": ["warn", { args: "none", varsIgnorePattern: "^_" }],
      "no-empty": ["warn", { allowEmptyCatch: true }],
    },
  },

  // ── Node code: the API proxy and any scripts ────────────────────────────────
  {
    files: ["api/**/*.js", "*.js", "*.mjs"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: { ...globals.node },
    },
    rules: {
      ...js.configs.recommended.rules,
      "no-undef": "error",
      "no-unused-vars": ["warn", { args: "none" }],
      "no-empty": ["warn", { allowEmptyCatch: true }],
    },
  },

  // ── Tests ───────────────────────────────────────────────────────────────────
  {
    files: ["test/**/*.{js,jsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: { ...globals.browser, ...globals.node, ...globals.vitest },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { react },
    rules: {
      ...js.configs.recommended.rules,
      "no-undef": "error",
      "react/jsx-no-undef": "error",
      "react/jsx-uses-vars": "error",
      "no-unused-vars": "off",
    },
  },
];
