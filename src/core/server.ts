import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema, ListToolsRequestSchema,
  type CallToolRequest, type CallToolResult, ListToolsResultSchema, type Implementation,
} from "@modelcontextprotocol/sdk/types.js";

// Each instance owns its adapter. Never share tools or request credentials across sessions.
export function createToolServer(
  identity: Implementation,
  list: () => Promise<{ tools: { name: string; inputSchema: unknown }[] }>,
  call: (request: CallToolRequest) => Promise<CallToolResult>,
): Server {
  const server = new Server(identity, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ListToolsResultSchema.parse(await list()));
  server.setRequestHandler(CallToolRequestSchema, call);
  return server;
}
