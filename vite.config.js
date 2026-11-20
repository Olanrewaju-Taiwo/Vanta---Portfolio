import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: { outDir: "dist" },
  server: {
    port: 3000,
    proxy: {
      // Python extraction pipeline (api/extract_document.py) — `npm run api:py`
      "/api/extract_document": {
        target: "http://127.0.0.1:3002",
        changeOrigin: true,
      },
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
    },
  },
});
