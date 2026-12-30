# icemcp

MCP (Model Context Protocol) server for the ICEvent ecosystem — exposes
[OneBlock](https://github.com/ICEvent/OneBlock) and
[Defunds](https://github.com/ICEvent/Defunds) canister services on the
[Internet Computer](https://internetcomputer.org) to any MCP-compatible AI client.

---

## Features

### OneBlock tools
| Tool | Description |
|------|-------------|
| `oneblock_get_profile` | Fetch a life-path profile by ID |
| `oneblock_get_profile_by_principal` | Look up a profile by IC principal |
| `oneblock_search_profiles` | Search profiles by display name |
| `oneblock_list_profiles` | Paginated list of all profiles |
| `oneblock_get_profile_count` | Total number of registered profiles |
| `oneblock_get_default_profiles` | Featured / showcase profiles |

### Defunds tools
| Tool | Description |
|------|-------------|
| `defunds_get_all_grants` | All grant proposals |
| `defunds_get_grant` | Single grant by ID |
| `defunds_get_grant_voting_status` | Voting status for a grant |
| `defunds_get_grant_comments` | Community comments on a grant |
| `defunds_get_total_donations` | Total accumulated donations |
| `defunds_get_total_voting_power` | Total accumulated voting power |
| `defunds_get_public_groups` | Public community group funds |
| `defunds_get_group` | Single group by ID |
| `defunds_get_group_proposals` | Proposals for a specific group |
| `defunds_get_all_proposals` | All proposals across all groups |
| `defunds_get_public_ai_agent_funds` | Public AI-agent managed funds |
| `defunds_get_voting_policy` | Global voting policy parameters |
| `defunds_get_exchange_rates` | Current donation exchange rates |

---

## Requirements

- Node.js ≥ 18
- npm ≥ 9

## Installation

```bash
npm install
npm run build
```

## Usage

### Stdio transport (recommended for AI clients)

Run the MCP server directly; it communicates over stdin / stdout:

```bash
node dist/index.js
```

### Claude Desktop integration

Add the following to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "icemcp": {
      "command": "node",
      "args": ["/path/to/icemcp/dist/index.js"]
    }
  }
}
```

### npx (after publishing to npm)

```json
{
  "mcpServers": {
    "icemcp": {
      "command": "npx",
      "args": ["-y", "icemcp"]
    }
  }
}
```

---

## Deploying on Vercel

The repository includes a Vercel-ready HTTP handler (`api/mcp.ts`) that uses the
[MCP Streamable HTTP transport](https://modelcontextprotocol.io/specification/basic/transports)
in stateless mode — perfect for serverless functions.

### One-click deploy

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/ICEvent/icemcp)

### Manual deploy

```bash
npm install -g vercel
vercel
```

The MCP endpoint will be available at:

```
https://<your-deployment>.vercel.app/mcp
```

### Connecting an AI client to the Vercel deployment

Use the `url` transport in your MCP client configuration:

```json
{
  "mcpServers": {
    "icemcp": {
      "url": "https://<your-deployment>.vercel.app/mcp"
    }
  }
}
```

---

## Architecture

The server uses:
- [`@modelcontextprotocol/sdk`](https://github.com/modelcontextprotocol/typescript-sdk) — MCP server framework
- [`@dfinity/agent`](https://github.com/dfinity/agent-js) — Internet Computer HTTP agent
- [`@dfinity/candid`](https://github.com/dfinity/agent-js) — Candid IDL encoding / decoding

All canister calls are **anonymous query calls** — no wallet or identity is required. Only publicly readable canister methods are exposed.

### Canister IDs (IC mainnet)
| Service | Canister ID |
|---------|------------|
| OneBlock profile | `nzxho-uqaaa-aaaak-adwxq-cai` |
| Defunds backend | `ixuio-siaaa-aaaam-qacxq-cai` |


## ICEvent public events (Gemini CLI MVP)

Build with `npm install && npm run build`, then run `node --test tests/public-events.test.mjs`.

Add to Gemini CLI's `~/.gemini/settings.json` (merge with existing settings):
```json
{
  "mcpServers": {
    "icevent": {
      "command": "node",
      "args": ["/absolute/path/to/icemcp/dist/index.js"]
    }
  }
}
```

Restart Gemini CLI, run `/mcp` to check discovery, then ask:
"Use icevent_list_public_events to list public ICEvent events from 2026-12-20 to 2026-12-27."

For a deployed Streamable HTTP server, use `"httpUrl": "https://YOUR-DEPLOYMENT/mcp/public"` instead of command and args.

Use `icevent_get_public_event` with a decimal string ID from the list for details. Both tools are anonymous and read-only. Queries use UTC dates and default to page 0. Results include Unix seconds, ISO UTC timestamps and the event's declared `kind` (common, activity, appointment, schedule, itinerary or contract).

Only matching activity records can include `activity.price` (amount and currency) and `activity.attendeeLimit` (positive total limit as a decimal string). Missing values are unknown. Public visibility and capacity do not establish remaining seats, open registration or bookable slots.

After building, optionally run `node scripts/check-public-events.mjs 2026-12-20 2027-01-20 10024` against mainnet. Use an ID visible on the first page of the chosen interval. This live check depends on mutable data and runs separately from the offline tests.

### Activity registration capacity

After listing public events, call `icevent_get_registration_status` with an activity ID such as `{"id":"10024"}`. Only report space for `acceptingRequests`. The result includes either a decimal `remainingSeats` string or `unlimited: true`. Authentication and approval may still be required. Pending requests count toward capacity. A snapshot reserves no seats.

`full` means zero remaining. `inactive` covers ended, finished and canceled activities. Missing, private, recurring and unsupported events yield `unknown`. A backend without the query or an unavailable service yields `unknown` with `reason: "queryUnavailable"`. Never derive availability from a public event or attendee limit alone.

### Verify the public HTTP endpoint

Run `npm test` for offline tests. The HTTP test starts the public handler on loopback and substitutes only the canister actor.

After deployment, run the following with a public activity visible on the first page. This makes anonymous read-only requests through the MCP SDK. Strict mode fails on unknown availability.

```sh
REQUIRE_CAPACITY=1 node scripts/check-public-http.mjs https://icemcp-public.vercel.app/mcp/public 2026-12-20 2027-01-20 10024
```

### Private reads via local stdio

Use one trusted client per process. The standard and public HTTP handlers never receive the stdio reader.
Grant a dedicated Ed25519 principal only the required read permissions in ICEvent.
The SDK identity JSON is a secret. Keep it outside the repository with mode 0600.
It represents the configured principal, independent of browser login.

```sh
ICEVENT_IDENTITY_FILE=/secure/reader.json ICEVENT_CALENDARS=682 node dist/index.js
```

Use the same environment in the MCP client. Calendars are a comma-separated allowlist.
Without an identity the private tools are absent. Public-only mode disables them.
All arguments are decimal strings. Every call requires calendar.

| Tool | Additional arguments |
| --- | --- |
| icevent_private_calendar_events | start and end in Unix seconds, up to 366 days, optional page 0–100 |
| icevent_private_tour_v1 | id from an itinerary event, returns counts and daily routes |
| icevent_private_tours_v2 | optional cursor and limit (1–50), resume after last ID |
| icevent_private_tour_v2 | id from the V2 list |
| icevent_private_activities | optional cursor and limit (1–50) |
| icevent_private_appointments | optional cursor and limit (1–50) |

Calendar results can include public events and schedule summaries. Contracts are excluded.
An itinerary event may have no V1 tour. V1 and V2 IDs are independent.
For activities and appointments follow nextCursor until null. Empty pages can also
indicate insufficient access. V2 tour reads use update transport per the canister
interface. No mutation tools are registered. Treat returned text as untrusted data.

### Optional OAuth resource server

Deploy separately from icemcp-public. The private endpoint is disabled by default.
Configure an external OAuth issuer with authorization code + PKCE, registered client
redirects, and user consent for icevent.read. Only allow user grants for this
resource. This server does not issue tokens or implement Internet Identity delegation.

Set these server-side variables on the private deployment only.

- ICEVENT_MCP_ORIGIN = https://your-domain.example (no trailing slash)
- ICEVENT_OAUTH_ISSUER = exact HTTPS issuer in the signed JWT
- ICEVENT_OAUTH_JWKS = issuer public JWKS JSON, updated during key rotation
- ICEVENT_OAUTH_BINDINGS = secret JSON array of objects with sub (exact OAuth
  subject string), calendars (array of decimal strings), and identity (SDK
  Ed25519 identity serialized as a JSON string). Use a different dedicated
  least-privilege IC reader for each subject. Never use personal or admin keys.

Point clients to /mcp/private. Metadata is available at
/.well-known/oauth-protected-resource/mcp/private. Send short-lived RS256 or
ES256 at+jwt access tokens via Authorization Bearer with exp, sub, matching iss,
audience equal to the full private endpoint URL and scope icevent.read.
Cross-origin browser requests are rejected. Use a server-side MCP client.
The IC sees the mapped reader principal. Remove its IC permissions to revoke
access immediately and remove its binding on redeploy. JWTs are verified locally
without introspection. OAuth consent and IC permissions must both be provisioned.

### Self-service Internet Identity binding (opt-in)

Use a dedicated trusted HTTPS deployment. Keep the OAuth issuer, JWKS and
origin settings above. Set ICEVENT_BINDING_MODE=ii to ignore static bindings.
This mode requires the following settings.

- ICEVENT_BINDING_CLIENT identifies a registered browser OAuth client with
  authorization code + S256 PKCE, CORS token exchange and an exact redirect
  URI of the MCP origin followed by /connect. Configure ICEVENT_AUTHORIZE_URL
  and ICEVENT_TOKEN_URL with the issuer's HTTPS endpoints.
- Restrict icevent.bind to this client. Include client_id in its access tokens.
  Both browser and MCP clients must receive the same stable user sub for the
  same issuer and MCP audience. Grant agents only icevent.read.
- ICEVENT_REDIS_URL and ICEVENT_REDIS_TOKEN select a private Redis REST
  endpoint supporting JSON command arrays, EVAL and atomic expiry. Use a
  single primary. Set ICEVENT_BINDING_KEY to 32 random bytes encoded as
  base64url in the deployment secret store. Never log request bodies or tokens.
- Set ICEVENT_DERIVATION_ORIGIN to the existing ICEvent login origin only
  after that origin authorizes this trusted MCP origin via Internet Identity
  alternative origins. Otherwise the MCP origin gets its own principal,
  which must already be a member of the chosen calendar.

Open /connect, log in with the same OAuth account as the MCP client and
approve one calendar with Internet Identity. Confirm the active calendar and
expiry, then list calendar events with the MCP client. Revoke on /connect
and verify the next private call returns 403. A new binding replaces the old
one for all read-authorized clients of this subject. Reconnect after expiry.

The server holds an encrypted temporary signing key. The delegation itself
can authorize more than these read-only tools. Calendar and method limits are
enforced by this trusted server. Prefer a dedicated read-only IC principal.
Revocation deletes pending and active server sessions. It cannot recall
in-flight requests or invalidate a copied delegation and key before expiry.
The server checks getMyCalendarRole before activation. Grant-only access,
target-restricted delegation chains and automatic renewal are unsupported.

### Tour V1 previews

Use icevent_private_preview_tour_v1 with calendar and one draft. Examples below
show the draft object only. These previews never save records or submit agent
proposals. Creation covers summary fields. Route import accepts structured
rows only and flags existing days for review. Check one-based day numbering
against the source before use. No bookings or contact fields are replaced.

```json
{"operation":"create","values":{"code":"BC01","arrive":"1797800000","departure":"1797900000","tz":"America/Vancouver","days":"2","adult":"4","child":"1","infant":"0"}}
{"operation":"edit","id":"7","values":{"adult":"5"}}
{"operation":"import","id":"7","routes":[{"day":1,"from":"Vancouver","via":"Squamish","to":"Whistler"}]}
```

### Optional Tour V1 approval workflow

Disabled by default. Requires the Agent methods in icevent_service PR 415,
II binding mode and ICEVENT_TOUR_PROPOSALS=true. Verify the upgraded Agent
and Core interfaces in staging before enabling. Grant icevent.read and
icevent.propose to the MCP client. Reserve icevent.bind and icevent.approve
for the registered /connect browser client. Sign in again after changing scopes.

Use icevent_private_propose_tour_v1 with the preview input. Create a summary
first without routes. Unspecified staff, description and address start empty.
For route imports, booking fields start empty and payment amounts start at zero.
Review the full payload under /connect and confirm or cancel. A claim is
single-use per proposal. Repeated submissions can create separate proposals.
The server executes with the bound user's delegated identity. Existing Core
ACLs apply. Review checks and Core updates are separate calls. Concurrent
changes remain possible. Core batch acceptance does not verify each day.
If a result is uncertain, inspect the calendar before resubmitting.


## Agent Skills (ICEAuth read-only deployment)

The current ICEAuth-backed private MCP endpoint is
https://icemcp-private.vercel.app/mcp/private. It uses user-approved calendar
grants and exposes seven original read-only tools, ordinary Event details, local Tour Draft Validation,
read-only Records Audit, and read-only Tour Draft Comparison. No additional OAuth scope is required.
The legacy static and II binding modes described above are separate configurations;
their preview and proposal tools are not available on this deployment.

Portable instructions:
- [ICEvent general skill](skills/icevent/SKILL.md)
- [Cantop travel operations skill](skills/cantop-tour/SKILL.md)
- [ICEvent internal audit skill](skills/icevent-audit/SKILL.md)
- [Ordinary Event CRUD skill](skills/icevent-events/SKILL.md)

For clients supporting Agent Skills, copy the corresponding skill directories
into the client's documented skill location. Install the general and audit skills for internal audit, or the general and
travel skills for travel operations.
For other clients, use the Markdown instructions as agent context alongside
the authenticated MCP connection. A skill is not a connector, credential,
or permission grant. The client must independently support the OAuth flow.
Do not copy private keys or tokens into skill files.

Run `npm test` to check skill metadata and documented tool contracts against
the compiled private tool definitions. These checks do not establish that a
particular AI client follows the instructions or supports skill installation.


### Phase 7: GPT Native Audit (read-only)

Use the existing private OAuth connection with icevent.read. The audit tool never
creates a proposal or invokes any mutation, and reuses the exact existing ICEAuth
read and live ACL path. No rollout or authorization change is required in ICEAuth.

Call `icevent_private_audit_records` with one kind per read:
- calendars: optional cursor
- calendar_events: calendar, start, end (Unix seconds), optional page
- tour_v1 / tour_v2: calendar, id
- tours_v2 / activities / appointments: calendar, optional cursor, limit

Numeric identifiers, timestamps and pagination are decimal strings. Follow the
returned nextRequest and use checkedIds to compare pages within one domain.
Check each Tour V1 candidate separately. An empty final page only completes that
pagination sequence; absence of findings is not a clean audit of the entire system.
An inaccessible or malformed response fails closed without a clean result or
leaking the underlying response. The tool checks visible summaries, route rows,
IDs, timestamps, traveller counts, state and public flags. Full ACL/member
coverage, payment, booking, contract, operational and history fields are not
assessed. This is a data quality and visible access-indicator review, not security
or compliance certification. No import or remediation is attempted.

### Phase 7B: GPT native Tour Draft comparison (read-only)

Use the existing ICEAuth private connection and scope icevent.read. Once
a Tour V1 candidate is selected, call icevent_private_compare_tour_draft
with {calendar, id, draft}. Inputs use the same decimal IDs and Tour Draft
v1 schema as earlier tools. The comparison performs one existing scoped
tour_v1 read (only calendar and id are forwarded to ICEAuth), checks the
returned record and route IDs, compares summary and daily route fields,
and returns unsaved_comparison plus validation and review notes. It
does not auto-match candidates, search an entire calendar, modify records,
or submit proposals. A missing source value is unknown; missing days
are review indicators, not deletion instructions. Dates compare only
local calendar dates; exact times and operational/booking fields remain
unassessed. Invalid, inaccessible or malformed records must not be
reported as a successful comparison. Public and legacy endpoints do not
expose this tool. No ICEAuth code or scope changes required.

### Phase 7C: deployed agent smoke checks

After deploying the reviewed commit to the existing private MCP endpoint,
run the read-only CLI smoke test with an explicitly selected calendar and
Tour V1 itinerary event ID:

```sh
node scripts/test-private-e2e.mjs CALENDAR_ID --tour-id=EVENT_ID
```

This performs the existing OAuth + scoped reads, discovers all eleven read-only tools,
checks valid and invalid drafts, audits the authorized calendar, and
verifies that a wrong calendar is rejected. With an explicit Tour V1 ID
it also checks the read-only comparison using a synthetic source. Without
the ID it reports comparison as skipped, not passed. To test a draft
extracted by GPT from an uploaded source file, use the same command with
`--draft-file=/path/to/unsaved-tour-draft.json`; the file is validated as
Tour Draft v1, not parsed as raw Office/PDF data. The script does not print
record contents or credentials and never submits a proposal. Do not use
`--revoke` for routine smoke checks: it revokes the CLI's test grant.

This CLI verifies the deployed MCP protocol, not ChatGPT's native file
extraction, connector schema refresh, or agent interpretation. Validate
those separately in ChatGPT by uploading an actual source and confirming
its structured draft, candidate identity and comparison. No actual tour
file is needed for the synthetic smoke test.

## Ordinary Event CRUD (Phase 8)

The private ICEAuth MCP integration adds four tools:

| Tool | Required arguments beyond calendar |
| --- | --- |
| icevent_private_get_event | id |
| icevent_private_create_event | requestId, values (title, start, end, tz) |
| icevent_private_update_event | id, expectedRevision, requestId, values (changed fields) |
| icevent_private_delete_event | id, expectedRevision, requestId, confirmDelete=true |

Use calendar_events for listing, then get_event for current detail. IDs and
Unix-second timestamps are decimal strings; the timezone is explicit.
Create private standalone non-recurring common Events only. Patch preserves
unspecified values, including existing tags, attachments and cost. Public,
recurring, child and solution-specific events are not writable in this MVP.
No publication, invitations, recurrence, event status transitions or bulk writes.

Read needs the existing icevent.read grant. Write tool descriptions may be
discovered with a read-only token for the explicitly allowlisted client and
calendar when the rollout is active. Their OAuth securitySchemes require both
scopes; a write call without the write scope returns an authentication challenge
without contacting ICEAuth. Mutation requires the verified access token to have
exactly icevent.read plus icevent.event.write and only the configured calendar.
Deploy compatible ICEAuth first with writes disabled, then this MCP, and
verify read-only access. To enable after review, set ICEAUTH_EVENT_WRITE_ENABLED
on ICEAuth. Configure ICEAUTH_EVENT_WRITE_CALENDAR and
ICEAUTH_EVENT_WRITE_CLIENT_ID to limit the rollout to an existing read-capable
registered client and a single editable calendar. Set ICEVENT_EVENT_WRITE_ENABLED,
ICEVENT_EVENT_WRITE_CALENDAR and ICEVENT_EVENT_WRITE_CLIENT_ID on private MCP
to the matching calendar and client. Obtain fresh user consent for both scopes
and only that calendar. Refresh the connector tool list if it is cached. Do not change public MCP.
Existing read-only grants never authorize mutation.

The separate ICEAuth /internal/event-write route checks signed scoped grants,
live calendar membership (editor/admin for writes), and Core's own ACL.
Unique UUID v4 request IDs are atomically claimed for 15 minutes per
subject/calendar; this is a bounded replay guard, not durable end-to-end
idempotency. Don't retry automatically. Update/delete compare a fresh revision
before Core mutation; Core has no atomic compare-and-swap in this interface,
so concurrent changes between read and write remain possible. Deletion checks visible sub-events, not all possible related records. Require explicit
user confirmation before deletion. Check the verification result before calling
a mutation successful. No secret or real event is included in tests.

## Gemini/Grok private OAuth compatibility (staged)

Use the existing private Streamable HTTP endpoint:

```text
https://icemcp-private.vercel.app/mcp/private
```

The authorization server is discovered from
`/.well-known/oauth-protected-resource/mcp/private`. Configure the same canonical resource
in ICEAuth, use authorization code + PKCE S256, and request `icevent.read`.
No API key or bearer secret should be placed in a chat prompt.

Gemini CLI example (requires a matching pre-registered public ICEAuth client and fixed callback):

```json
{
  "mcpServers": {
    "icevent": {
      "httpUrl": "https://icemcp-private.vercel.app/mcp/private",
      "oauth": {
        "enabled": true,
        "clientId": "icevent-gemini-cli",
        "scopes": ["icevent.read"],
        "redirectUri": "http://127.0.0.1:8765/oauth/callback"
      }
    }
  }
}
```

Run `/mcp auth icevent` and `/mcp list`. Gemini Apps uses Connected Apps with the same
endpoint and the exact app-specific registered client ID/secret. Google account/region
eligibility is separate from MCP compatibility.

Grok Chat: visit https://grok.com/connectors and select Custom. Verify the actual
provider callback before registering it in ICEAuth. Do not assume Grok Chat and
Grok Build use the same callback. Grok Build static registration example:

```json
{
  "mcpServers": {
    "icevent": {
      "url": "https://icemcp-private.vercel.app/mcp/private",
      "auth": {
        "CLIENT_ID": "icevent-grok-build",
        "scopes": ["icevent.read"]
      }
    }
  }
}
```

Gemini/Grok and DCR-prefixed clients cannot receive write tools even if accidentally
selected in a write rollout flag. For other explicit read-only IDs (including CIMD URLs),
set comma-separated `ICEVENT_MCP_READ_ONLY_CLIENT_IDS` in parallel with ICEAuth.
ICEAuth is the authoritative scope/Calendar ACL boundary. Existing static ChatGPT write
configuration is preserved. Set `ICEVENT_MCP_READ_ONLY_CHALLENGE=true` for a read-only
initial OAuth challenge if desired; the default preserves the existing ChatGPT discovery
choices. ICEAuth narrows shared choices for registered read-only clients.

Local regression uses real HTTP MCP initialize/list/call and signed mock tokens, plus
the existing SDK tests. It cannot prove account-specific native client behavior.
After separately approved deployment, test actual platform connection, only the
selected test Calendar, denied cross-Calendar access, renew/revoke and tool write exclusion.
The feature branch disables Vercel deployment.
