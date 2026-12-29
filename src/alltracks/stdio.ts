import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createAllTracksServer, publicTrails } from "./server.js";

const server = createAllTracksServer(publicTrails(process.env.ALLTRACKS_CANISTER_ID));
await server.connect(new StdioServerTransport());
