# Private AllTracks adapter

This handler is separate from the public trail service and is not included in public staging. No production route is enabled. Configure a dedicated HTTPS origin, resource ending in /mcp/private, issuer, pinned key resolver and AllTracks client ID. Wire read to a trusted ICEAuth gateway that validates the original token, active grant and native identity on every call. Never derive authority from a request argument.

Only alltracks_my_tracks and alltracks_my_track are registered. Inputs are pagination or an opaque track ID. Returned data excludes raw coordinates, file URLs, owner identifiers and group information. The client must obtain alltracks.read consent for alltracks:my-tracks. No writes or access to another owner's tracks are supported.

Release requires backend visibility enforcement, a verified user binding and an authenticated gateway connection. Keep the private handler disabled until these are in place.

privateAllTracksGateway connects the handler to the configured issuer's /alltracks/read endpoint. Use a dedicated 32-byte random base64url service key shared with ICEAuth. Requests do not follow redirects. No public staging route imports the gateway.
