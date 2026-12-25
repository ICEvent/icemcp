# Phase 15C — Tour V2 manual workflow draft

Private remote MCP, explicit V7 read-only consent. V6 count previews and
prior reads remain available. No new write scope or native mutation endpoint.

Two exclusive input modes, after resolving the exact Calendar and V2 Tour:
- Departure window: {"calendar":"682","id":"7","changeKind":"departure_window","occurrenceId":"91","newStart":"1790010000","newEnd":"1790096400"}.
  Both timestamps are absolute UTC Unix seconds; positive, increasing and
  bounded to a 366-day window. Present the native timezone and confirm DST/
  local time with the user before converting. This is one occurrence, not
  an entire multi-departure Tour. No automatic itinerary date shift.
- Itinerary move: {"calendar":"682","id":"7","changeKind":"itinerary_move","itemId":"3","targetDayId":"2","targetPosition":"0"}.
  Target day and item must exist within the same native Tour. Target
  position is an explicit native Nat; occupied positions block the draft,
  and no automatic reordering or occurrence relinking occurs.

The preview validates canonical source membership before related link enrichment.
It returns an advisory proposal, overlap observations, linked resource window
evidence, existing itinerary position, and bounded Phase 15B read evidence
(max 6 departure booking pages, 10 itinerary links, 3 supplier pages and 4
references per ledger type; target departure/item prioritized). A native
overlap does not prove an operational conflict, and lack of an overlap
does not establish availability. Missing ends and partial reads remain unknown.

The deterministic task DAG has target confirmation, schedule review, booking,
supplier and resource review, finance reconciliation, then human review.
All tasks are pending unsaved drafts: no Todo creation, assignment, due
date, approval, operation ID, journal or write. No task is certified
complete by the preview. Terminal Tour status, non-scheduled departures,
and occupied positions block; denied parent data is unavailable; unchanged
targets yield no_change. Advisory fingerprint changes yield stale_review;
the fingerprint is not an approval token or atomic dependency snapshot.
External bookings, expenses, quotes, and actual availability remain
unverified. Phase 14D live integration remains a separate release gate.
