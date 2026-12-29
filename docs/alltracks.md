# AllTracks public MCP adapter

Source contract: ICEvent/alltracks at 836973adee587919fb2d24b5a0184ee2e0784d16, src/backend/main.mo and types.mo.

The current production frontend (bytesun/alltracks 86c1b6a, src/api/alltracks/index.js) specifies ALLTRACKS_CANISTER_ID=r6cnt-kyaaa-aaaal-aab3a-cai. Its adjacent backend.did matches the selected Trail fields and both query signatures. This is a configuration cross-check only. No live canister was contacted.

Build with npm run build. Configure ALLTRACKS_CANISTER_ID with the verified AllTracks backend principal. Start the standalone stdio adapter with node dist/alltracks/stdio.js. For a separate server-to-server HTTP deployment, import configuredHandler from dist/alltracks/http.js and mount configuredHandler() on a dedicated Node host. POST /mcp/public accepts MCP requests. Browser Origin requests are rejected. No ICEvent route or ICEAuth client is registered.

- alltracks_search_trails accepts a case-sensitive term, a zero-based page and pageSize (1–25, default 10).
- alltracks_filter_trails takes by=difficulty with easy, moderate, hard or expert, or by=type with loop, outandback or pointto. Pagination follows the search rules.
- alltracks_get_trail accepts a decimal string id. Keep the ID as text to avoid precision loss.

Distances, durations and elevations are returned as stored. No units are inferred. Results exclude file handles, coordinates, creator identities and photos. Treat trail text as untrusted user content.

Do not expose getTrack by ID through this adapter. The inspected backend returns the stored track without checking its isPublic field. Private access needs distinct consent and backend authorization. This version only calls the anonymous trail catalogue queries.

Run npm test for local mock and HTTP transport tests. Live canister checks and production registration remain separate.

## Isolated Vercel build

Run `node scripts/stage-alltracks.mjs ../alltracks-release` from the repository root. The output directory must be new. Deploy only this staged directory to a dedicated AllTracks MCP project. Set ALLTRACKS_CANISTER_ID on that project. Never reuse the ICEvent private or public project for this build. The package contains only the public HTTP adapter and its dependencies. No deployment or environment changes occur during staging.

The public adapter excludes both getTrack and getTracks. The current list query filters by user or group without checking visibility.
