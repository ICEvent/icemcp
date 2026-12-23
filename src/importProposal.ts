import {buildImportReviewPlan} from "./importReviewPlan.js";
import {prepareVerifiedRoutes} from "./tourImportVerification.js";
import type {workflow} from "./tourWorkflow.js";
type Proposer=Pick<ReturnType<typeof workflow>,"propose">;
// Internal orchestration only. Caller must authenticate and obtain explicit review.
// Never expose this helper as a direct write or approval endpoint.
export async function stageSummaryProposal(raw:unknown,options:unknown,proposer:Proposer){
 const plan=buildImportReviewPlan(raw,options);
 if(plan.status!=="unsaved_plan")return {status:"blocked" as const,plan};
 const summary=plan.summary;
 const snapshot="reviewedSnapshot" in summary?summary.reviewedSnapshot:undefined;
 if(summary.args.draft.operation==="edit"&&snapshot===undefined)throw Error("Missing reviewed snapshot");
 const proposal=await proposer.propose(summary.args,snapshot);
 return {status:"pending_summary" as const,plan,proposal};
}
export async function stageRouteProposal(raw:unknown,expected:unknown,actual:unknown,existingDays:unknown,proposer:Proposer){
 const plan=prepareVerifiedRoutes(raw,expected,actual,existingDays);
 if(plan.status!=="unsaved_routes")return {status:"blocked" as const,plan};
 const proposal=await proposer.propose(plan.prepared.args,plan.reviewedSnapshot);
 return {status:"pending_routes" as const,plan,proposal};
}
