import type { IncomingMessage, ServerResponse } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpServer } from "../src/createServer.js";

// Extend IncomingMessage to reflect the JSON body Vercel injects before the
// handler is called (the raw stream is already consumed at that point).
type VercelIncomingMessage = IncomingMessage & { body?: unknown };

/**
 * Create a fresh MCP server + stateless transport pair, connect them, and
 * return both so the caller can dispatch the request and clean up afterwards.
 *
 * Stateless mode (sessionIdGenerator: undefined) means no session is kept
 * across requests — each invocation is fully self-contained.  This is the
 * correct model for Vercel serverless functions where instances are ephemeral.
 */
async function createStatelessHandler(publicOnly: boolean, reader?: Parameters<typeof createMcpServer>[1]) {
  const server = createMcpServer(publicOnly, reader);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: !!reader && "remoteReadOnly" in reader && reader.remoteReadOnly === true,
  });
  await server.connect(transport);
  return { server, transport };
}

export async function handleMcp(
  req: VercelIncomingMessage,
  res: ServerResponse,
  publicOnly = false,
  reader?: Parameters<typeof createMcpServer>[1]
): Promise<void> {
  if (process.env.ICEVENT_BINDING_MODE === "iceauth" && (!reader || !("remoteReadOnly" in reader) || reader.remoteReadOnly !== true)) {
    res.writeHead(404, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ error: "not_found" }));
    return;
  }
  if (req.method === "GET" && reader && "remoteReadOnly" in reader && reader.remoteReadOnly === true) {
    res.writeHead(405, { Allow: "POST", "Cache-Control": "no-store" });
    res.end();
    return;
  }
  if (req.method === "POST") {
    const { server, transport } = await createStatelessHandler(publicOnly, reader);
    // Vercel pre-parses JSON bodies; pass the parsed body directly so the
    // transport does not attempt to re-read the already-consumed stream.
    res.once("close", () => server.close());
    await transport.handleRequest(req, res, req.body);
    return;
  }

  if (req.method === "GET") {
    // SSE streaming endpoint — each long-lived connection gets its own server.
    const { server, transport } = await createStatelessHandler(publicOnly, reader);
    res.once("close", () => server.close());
    await transport.handleRequest(req, res);
    return;
  }

  res.writeHead(405, { Allow: "GET, POST", "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Method Not Allowed" }));
}

export default async function handler(req: VercelIncomingMessage, res: ServerResponse): Promise<void> {
  await handleMcp(req, res, false);
}
