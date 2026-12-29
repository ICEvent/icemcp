import type { ServerResponse } from "node:http";
import { serveStateless, type ParsedRequest } from "../src/core/http.js";
import { createMcpServer } from "../src/createServer.js";

export async function handleMcp(
  req: ParsedRequest,
  res: ServerResponse,
  publicOnly = false,
  reader?: Parameters<typeof createMcpServer>[1]
): Promise<void> {
  const remote = !!reader && "remoteReadOnly" in reader && reader.remoteReadOnly === true;
  if (process.env.ICEVENT_BINDING_MODE === "iceauth" && !remote) {
    res.writeHead(404, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ error: "not_found" }));
    return;
  }
  await serveStateless(req, res, () => createMcpServer(publicOnly, reader), remote ? "post-only" : "streamable");
}

export default async function handler(req: ParsedRequest, res: ServerResponse): Promise<void> {
  await handleMcp(req, res, false);
}
