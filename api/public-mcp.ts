import type { IncomingMessage, ServerResponse } from "node:http";
import { handleMcp } from "./mcp.js";

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await handleMcp(req, res, true);
}
