// Vercel serverless entry: every /api/* request is rewritten here (vercel.json) and handled by the Hono app.
import { handle } from "hono/vercel";
import { app } from "../server/app.ts";

export default handle(app);
