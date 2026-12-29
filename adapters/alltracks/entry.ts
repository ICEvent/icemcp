import type { ServerResponse } from "node:http";
import type { ParsedRequest } from "../../src/core/http.js";
import { configuredHandler } from "../../src/alltracks/http.js";

let handle: ReturnType<typeof configuredHandler> | undefined;

export default async function handler(req: ParsedRequest, res: ServerResponse) {
  try {
    // Vercel can pass the rewritten function path to the Node handler.
    if (req.url === "/api/alltracks") req.url = "/mcp/public";
    handle ??= configuredHandler();
    await handle(req, res);
  } catch {
    if (res.headersSent) return res.end();
    res.writeHead(503, { "Cache-Control": "no-store", "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "service_unavailable" }));
  }
}
