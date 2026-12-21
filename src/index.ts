#!/usr/bin/env node
import { configurePrivate } from "./private.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createMcpServer } from "./createServer.js";

async function main() {
  const server = createMcpServer(false, configurePrivate());
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("icemcp MCP server running on stdio");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
