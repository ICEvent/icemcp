# Shared MCP core

The internal TypeScript entry point is src/core/index.ts. It does not register any ICEvent tools or read application environment variables. It is compiled with this repository and is not a separately published package.

## Adapter responsibilities

1. Select a trusted issuer, audience and local key set in server configuration. Call verifyBearer with the required scope for the endpoint. Map 401 to the application's discovery challenge and 403 to a permission denial. Never log the returned token.
2. Check the application client, resource membership, business consent and live permissions before invoking privileged operations. Token verification alone cannot authorize writes. Refresh and approval records remain with ICEAuth.
3. Call serveStateless with a factory that constructs a fresh createToolServer instance. Choose post-only for private JSON requests and streamable for GET/SSE support. Handle routing and authentication before transport creation.
4. Supply application-specific listing and dispatch callbacks. Check permissions again in dispatch even when the tool is omitted from discovery. Use toText for IC values and return only public error messages.

The ICEvent adapter is in api/private-mcp.ts, api/mcp.ts and src/createServer.ts. Existing serialization imports from createServer remain valid.

## Verification

Run npm test. The shared-core tests use generated test credentials, in-memory transports and a loopback HTTP server. No deployed canister or live OAuth account is required.
