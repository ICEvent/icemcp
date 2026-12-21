import type { IncomingMessage, ServerResponse } from "node:http";
import { createLocalJWKSet, jwtVerify } from "jose";
import { Ed25519KeyIdentity } from "@icp-sdk/core/identity";
import { signedReader } from "../src/private.js";
import { handleMcp } from "./mcp.js";

const scope = "icevent.read";
const metadataPath = "/.well-known/oauth-protected-resource/mcp/private";

function config() {
  const { ICEVENT_MCP_ORIGIN: origin, ICEVENT_OAUTH_ISSUER: issuer,
    ICEVENT_OAUTH_JWKS: keys, ICEVENT_OAUTH_BINDINGS: bindings } = process.env;
  if (!origin || !issuer || !keys || !bindings || process.env.MCP_PUBLIC_ONLY === "true" ||
      process.env.VERCEL_PROJECT_NAME === "icemcp-public") return;
  const url = new URL(issuer);
  if (new URL(origin).origin !== origin || !origin.startsWith("https://") ||
      url.protocol !== "https:" || url.search || url.hash || url.username || url.password) return;
  return { origin, issuer, resource: origin + "/mcp/private",
    verify: createLocalJWKSet(JSON.parse(keys)), bindings: JSON.parse(bindings) };
}

type Binding = { sub: string; calendars: string[]; identity: string };
export function privateHandler(factory = signedReader, metadata = false) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader("Cache-Control", "private, no-store");
    const stop = (code: number) => { res.writeHead(code); res.end(); };
    let cfg;
    try { cfg = config(); } catch { return stop(503); }
    if (!cfg) return stop(404);
    if (req.headers.origin && req.headers.origin !== cfg.origin) return stop(403);
    if (metadata) {
      if (req.method !== "GET") return stop(405);
      res.setHeader("Content-Type","application/json");
      res.end(JSON.stringify({resource: cfg.resource, authorization_servers: [cfg.issuer],
        scopes_supported: [scope], bearer_methods_supported: ["header"]}));
      return;
    }
    const deny = (code: number) => {
      res.setHeader("WWW-Authenticate", 'Bearer resource_metadata="' + cfg.origin + metadataPath +
        '", scope="' + scope + '"' + (code === 403 ? ', error="insufficient_scope"' : ''));
      stop(code);
    };
    const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization ?? "")?.[1];
    if (!token) return deny(401);
    let payload;
    try {
      ({payload} = await jwtVerify(token, cfg.verify, {issuer:cfg.issuer, audience:cfg.resource,
        algorithms:["RS256","ES256"], requiredClaims:["exp","sub"], typ:"at+jwt"}));
    } catch { return deny(401); }
    if (typeof payload.scope !== "string" || !payload.scope.split(" ").includes(scope) ||
        typeof payload.sub !== "string" || !payload.sub || payload.cnf !== undefined) return deny(403);
    let reader;
    try {
      const matches: Binding[] = cfg.bindings.filter((b: Binding) => b.sub === payload.sub);
      if (matches.length !== 1) return stop(403);
      const {calendars, identity} = matches[0];
      if (!Array.isArray(calendars) || !calendars.length ||
          !calendars.every(c => typeof c === "string" && /^[1-9][0-9]{0,19}$/.test(c))) return stop(503);
      reader = factory(calendars, Ed25519KeyIdentity.fromJSON(identity));
    } catch { return stop(503); }
    await handleMcp(req, res, false, reader);
  };
}

export default privateHandler();
