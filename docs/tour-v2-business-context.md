# Phase 13: canonical Tour V2 private reads

Backend source pin: ICEvent/icevent_service master commit
339c369952710150ef1f2d32f80851657cea1d55 (not a live deployment).
Use the canonical V2 ID from listToursV2; never use a Core Event/V1 ID
or infer links from equal numbers, dates, or names.

All eight appended tools use the ICEAuth remote private reader only:
- tour_business_context_v2: bounded operational context
- tour_revision_v2: native owner/explicit read grant required
- tour_occurrences_v2: exclusive occurrence ID cursor
- tour_bookings_v2: checked occurrence and native Calendar edit authority
- tour_assignments_v2: native calendar access administrator authority
- tour_resource_reservations_v2: native itinerary update authority (read call only)
- tour_commerce_links_v2: checked itinerary item, declared references
- tour_mutation_receipt_v2: original caller, exact 64 lowercase hex operation ID

No write method is present in the dedicated actors; no write scope, agent
binding, approval, mutation, or transaction execution is added. V5 read
consent is required for the new operations; existing V2–V4 permissions
continue unchanged. Calendar membership/ACL and active grant are checked
at the ICEAuth boundary; delegated identity is used for every native call.
V2 scope is rechecked before response. Native permission errors do not
become empty results. An inconsistent returned identity, Calendar,
parent, occurrence, booking seat, or link target fails closed.

Context reads the canonical Tour before and after dependency reads.
The native Tour revision, if available, is compared before and after.
It does NOT version child records and the context is not an atomic
cross-domain snapshot. Native revision/receipt endpoints may be missing
on existing deployments until the backend is upgraded. No fallback to V1.
Receipt null is not proof of failure or safe retry.

Bounded context samples at most 6 occurrences' first booking pages (20
each), 10 itinerary item commerce links, 50 staff and 50 resource
reservations, three supplier pages and four exact referenced invoices
and four exact referenced payments. Unpaged native vectors are rejected
beyond 2,000 rows, sections limited to 45 KB and response to 160 KB.
Calls use a shared 32-second budget plus final checks. Partial, unavailable,
unsupported, and unread parents are explicit, and further standalone
reads use the supplied cursors and canonical IDs.

Supplier lookups use only canonical same-Calendar supplier IDs declared
by checked itinerary links. Saved-provider variants are not disclosed.
Ledger lookups verify exact record ID and Calendar against the declared
invoice/payment references, but do not verify the semantic correctness
of the link, settlement, or profit. No expense, voucher document, or
canonical Tour document association is inferred. Use existing finance
tools for separately authorized details; no V1 ledger eventId fallback.

Time: Occurrence and ResourceReservation windows/hold expiry and booking
observedAt use Unix seconds; Tour/itinerary/staff audit timestamps and staff
validity use Motoko Time.now nanoseconds. Ledger fields retain their native
time units. Existing V1 audit/change-plan/preflight tools are unchanged
and cannot accept a V2 identifier as a migration bridge.

Local validation: npm test in each repo and ICEAuth
`node scripts/sync-reader.mjs --check`. Live identity/ACL, actual Candid
responses and deployed native method availability need integration testing
after an explicitly approved rollout; no deployment is part of Phase 13.
