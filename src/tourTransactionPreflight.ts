// Phase 11: server-side read-only execution readiness, not an approval or
// write manifest. Current native V1 editTour accepts a full record and has no
// expected revision/idempotency parameter in the verified Candid declaration.
import type {tourBusinessContext} from "./tourBusinessContext.js";
import {planTourChange} from "./tourChangePlan.js";
export const tourTransactionOperation="tour_transaction_preflight";
export const tourTransactionDefinition=[tourTransactionOperation,
 "Re-read the exact selected Calendar Tour V1 change preview (same absolute targets and required expectedPlanFingerprint). Report stale/blocked/no-change and mandatory transaction gates, including missing native atomic write support. Read-only, does not prepare a persisted journal, approve or execute anything.","id expectedPlanFingerprint","adult child infant arrive departure"];
type Context=Awaited<ReturnType<typeof tourBusinessContext>>;
export function tourTransactionPreflight(ctx:Context,calendar:bigint,id:bigint,args:Record<string,string>){
 const plan=planTourChange(ctx,calendar,id,args);
 const matched=plan.fingerprintComparison==="matches_observed_fields_only";
 const candidate=plan.status==="review_required"&&matched;
 const unassessed=plan.coverage.sections.filter(s=>s.status!=="read").map(s=>({section:s.section,status:s.status}));
 const manualDomains=[...new Set(plan.impacts.filter(x=>x.level!=="unknown").map(x=>x.domain))].sort();
 const gates=[
  {gate:"exact_reviewed_targets",status:matched?"observed_match":"blocked",reason:"The previous plan fingerprint must match a fresh server-read projection of the same explicit targets."},
  {gate:"valid_active_tour_and_change",status:plan.status==="blocked"?"blocked":plan.status==="no_change"?"not_applicable":candidate?"observed_valid":"blocked",reason:"Terminal tours, invalid summary/date targets, stale review and no-op cannot be executed."},
  {gate:"dependency_review",status:"not_satisfied",reason:"Observed changes, conflicts, and missing Original Files, Todo, asset schedules or payment-history coverage require review of actual dependencies."},
  {gate:"transaction_specific_approval",status:"not_satisfied",reason:"Read consent and a matching fingerprint do not approve a transaction. A future browser approval must bind the exact manifest, identity, resource and expiry."},
  {gate:"native_atomic_precondition_and_idempotency",status:"blocked",reason:"The verified legacy editTour Candid interface takes a full Tour record without expected revision or idempotency key. No atomic conditional update or native command receipt is currently verified."},
  {gate:"durable_execution_journal",status:"not_connected",reason:"The isolated transaction journal foundation is not wired to this MCP operation, a production store, or a native Tour writer."},
  {gate:"read_back_and_recovery",status:"not_connected",reason:"Future writes require a native request-bound receipt, read-back verification, and a halt on uncertain outcomes; automatic retries and compensation are not authorized."}
 ];
 return {schemaVersion:1,kind:"calendar_tour_v1_transaction_preflight",calendarId:calendar,tourId:id,
  status:plan.status==="blocked"?"blocked":plan.status==="no_change"&&matched?"no_change":!matched?"stale_review":"execution_blocked",
  readOnly:true,executionAuthorized:false,journalPersisted:false,policyVersion:"tour-v1-preflight/1",
  planStatus:plan.status,planFingerprint:plan.planFingerprint,fingerprintComparison:plan.fingerprintComparison,blockedReasons:plan.blockedReasons,
  scopeChecked:"delegated_caller_visible_context",coverage:plan.coverage,
  // This is only a descriptive summary-edit candidate. Never emit a native
  // write payload or a journal manifest with fabricated CAS revision values.
  candidate: candidate?{kind:"summary_change_review",before:plan.before,proposed:plan.proposed,changes:plan.changes,travellers:plan.travellers,dates:plan.dates}:null,
  manualReview:{domains:manualDomains,unassessed,impacts:plan.summary,requiresOriginalSourceReview:true},
  gates,
  recoveryPolicy:{retryAutomatically:false,compensateAutomatically:false,unknownOutcome:"stop_and_read_back",partialOutcome:"retain_verified_steps_and_require_new_review"},
  limitations:["Only the read-only V1 change preview was revalidated, not the complete business transaction or an atomic snapshot.","No new write scopes, approval, journal entry, native command, task or business mutation were created.","Do not pass a matching fingerprint or this candidate to editTour, any other create/edit/delete tool, or an approval endpoint. Native conditional update and request-bound verification remain prerequisites."]};
}
