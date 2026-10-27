import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Vite serves the React app on :5173 and forwards /api/* to the Hono server on :8787.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { "/api": "http://localhost:8787" },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
});
