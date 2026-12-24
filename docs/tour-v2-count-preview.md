# Phase 15A — Tour V2 canonical passenger count review

The private remote MCP tool `icevent_private_tour_count_change_preview_v2`
uses ICEAuth's existing authenticated read path and Calendar/native ACL.
Fresh V6 consent is required; V5 grants retain existing canonical reads.
There is no additional OAuth write scope or execution endpoint.

Example: “把这个团成人改为18，儿童改为0” after resolving a specific
Calendar and canonical V2 Tour:
```json
{"calendar":"682","id":"7","adult":"18","child":"0"}
```
The omitted infant count is unchanged. Targets must be canonical nonnegative
decimal strings, maximum 100000, with at least one target. For a relative
request, clarify the category, read current native counts, then calculate the
absolute target. Do not guess the Tour ID or fall back to V1.

The preview returns previous/target/result/delta counts and totals, revision,
eligibility, bounded dependency coverage and an advisory fingerprint. Draft
Tours with no occurrences can reach `review_required`; any occurrence or a
non-draft Tour is blocked for this pilot. Missing mandatory evidence is
unavailable; an exact unchanged target is `no_change`. Rechecking an existing
preview with `expectedPreviewFingerprint` may return `stale_review`, requiring
a new review. A changed native root/revision during the read fails closed.

Staff/resources/commerce evidence is summarized, not a commitment or
availability guarantee. Booking and finance evidence is not examined by this
tool; authorized separate context reads are needed. Missing or partial
evidence is unknown, not empty. The fingerprint covers observed evidence
only; child reads are bounded and non-atomic. It is neither approval nor a
native operation ID. No transaction journal, approval, mutation or execution
authorization is produced. Phase 14D live fixture acceptance remains a
separate requirement before any execution rollout.
