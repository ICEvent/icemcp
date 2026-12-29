import type { ServerResponse } from "node:http";
import { serveStateless, type ParsedRequest } from "../core/http.js";
import { createAllTracksServer, publicTrails, type TrailQueries } from "./server.js";

// Mount only on the separate AllTracks host. No route is added to ICEvent.
export function allTracksHandler(api: TrailQueries) {
  return async (req: ParsedRequest, res: ServerResponse) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.url !== "/mcp/public" || req.headers.origin) {
      res.writeHead(req.headers.origin ? 403 : 404).end();
      return;
    }
    await serveStateless(req, res, () => createAllTracksServer(api), "post-only");
  };
}

export function configuredHandler() {
  return allTracksHandler(publicTrails(process.env.ALLTRACKS_CANISTER_ID));
}
