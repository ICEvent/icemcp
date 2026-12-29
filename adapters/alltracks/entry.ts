import type { ServerResponse } from "node:http";
import type { ParsedRequest } from "../../src/core/http.js";
import { configuredHandler } from "../../src/alltracks/http.js";

let handle: ReturnType<typeof configuredHandler> | undefined;

export default async function handler(req: ParsedRequest, res: ServerResponse) {
  try {
    // Vercel can pass the rewritten function path to the Node handler.
    const path = new URL(req.url ?? "/", "https://localhost").pathname;
    if (path === "/api/alltracks" || path === "/mcp/public") req.url = "/mcp/public";
    handle ??= configuredHandler();
    await handle(req, res);
  } catch {
    if (res.headersSent) return res.end();
    res.writeHead(503, { "Cache-Control": "no-store", "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "service_unavailable" }));
  }
}
