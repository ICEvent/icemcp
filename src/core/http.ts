import type { IncomingMessage, ServerResponse } from "node:http";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

export type ParsedRequest = IncomingMessage & { body?: unknown };

// Adapters authenticate before dispatch. Each request gets a fresh server and transport.
export async function serveStateless(
  req: ParsedRequest, res: ServerResponse, create: () => Server,
  mode: "post-only" | "streamable",
): Promise<void> {
  const postOnly = mode === "post-only";
  if (req.method !== "POST" && (postOnly || req.method !== "GET")) {
    res.writeHead(405, {
      Allow: postOnly ? "POST" : "GET, POST",
      "Cache-Control": "no-store",
      "Content-Type": "application/json",
    });
    res.end(JSON.stringify({ error: "Method Not Allowed" }));
    return;
  }
  const server = create();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: postOnly,
  });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    void server.close().catch(() => {});
  };
  try {
    await server.connect(transport);
    if (res.destroyed) return close();
    res.once("close", close);
    // Serverless hosts may already have consumed the request stream.
    await transport.handleRequest(req, res, req.method === "POST" ? req.body : undefined);
  } catch (error) {
    res.off("close", close);
    close();
    throw error;
  }
}
