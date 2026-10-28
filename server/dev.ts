// Local API server: http://localhost:8787/api/*
// Vite (port 5173) forwards /api requests here, so the browser only talks to one address.
import { existsSync } from "node:fs";
import { serve } from "@hono/node-server";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// Import after the env file is loaded so the keys are visible to the app.
const { app } = await import("./app.ts");

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port }, () => console.log(`Kanak API on http://localhost:${port}/api/health`));
