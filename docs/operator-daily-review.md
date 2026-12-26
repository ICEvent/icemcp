# Operator Daily Review — MVP (read only)

One new remote-private MCP tool, `icevent_private_operator_daily_review`,
composes existing ICEAuth operations for one explicitly authorized Calendar:

- Tour V2 list + per-Tour business context (same existing follow-up classifier).
- Ledger finance follow-up review for receivables and payables, separately.
- Todo list, new and progress, all native Todo types.

No new ICEAuth operation, OAuth scope, Canister, storage dependency, approval
or write capability is introduced. Existing per-request ACL and read-version
checks remain authoritative. The earlier isolated approval/persistence pilots
are not invoked by this tool.

## Request / continuation

All times are UTC Unix-second strings. `start/end` is the half-open departure
window; `financeStart/financeEnd` is the half-open Ledger record-date window
(up to 366 days, not a due-date range). `asOf` is the evaluation time,
`horizonDays` is 7 or 30. Choose windows explicitly with the operator; older
arrears may require earlier finance intervals.

Initial request omits continuation. Each call reads at most 3 Tours, 3 invoices,
3 expenses, and one native page each of new/progress Todos. Pass
`nextContinuation` unchanged with the same other inputs to continue. A source
with a null token is skipped, not re-read. A page limit or unavailable source is
not complete. Unavailable sources retain their token for explicit manual retry;
do not automatically retry. Each source has a 40-second budget and the remote
reader propagates its cancellation signal. If all requested reads fail, the
tool fails rather than producing an empty successful report.

## Interpretation

The checklist is sorted by urgent / soon / verify / routine, then time and
stable key. Departure dates are not Todo due dates. Pending/secured payment
requires verification rather than contacting customers. Expense due dates
and payable amounts remain unknown. Exact verified invoice balance is kept
in native integer minor units with currency and decimals; no combined total.

Existing Todo matching uses exact fixed pilot title/description/tag format
and canonical source IDs. Matching rows are represented once with their
visible Todo IDs, status and assignee; the tool does not consult the native
claim journal. Unmatched tagged tasks carry `possibleFindingKey` for cross-page
merging. A match is not proof of provenance, and absence of a match is not
proof that a task does not exist. Never use this report to create, delete,
close or retry a task automatically. A Todo observed in both new and progress
during a non-atomic scan is reported as conflicting, not linked.

The caller must merge stable item keys and possible source keys across pages;
conflicting snapshots require rereading. Coverage is per page, caller-visible
only, and not an atomic global scan; empty results do not prove no work.
Open Calendar Todos are not necessarily assigned to the requesting operator.
No user-facing production wiring or deployment is performed by this change.

## Verification

```bash
npm test
```

The MCP integration test uses an in-memory transport and mocked ICEAuth HTTP
responses to verify routing, authorization boundaries, pagination, priority,
cross-page matching, cancellations and no write calls. It is not a production
OAuth or native Ledger/Canister test.
