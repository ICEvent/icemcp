import {z} from "zod";
import {validateTourDraft} from "./tourDraft.js";
import {matchTourDraft} from "./tourMatch.js";
import {prepareTourCreate,prepareTourEdit} from "./tourDraftAdapter.js";
const nat=z.string().regex(/^[1-9][0-9]{0,19}$/);
const candidate=z.strictObject({id:nat,calendar:nat,code:z.string(),arrival:z.iso.date().nullable(),departure:z.iso.date().nullable()});
const options=z.strictObject({
 calendar:nat,scanComplete:z.boolean(),candidates:z.array(candidate).max(10000),
 decision:z.discriminatedUnion("operation",[
  z.strictObject({operation:z.literal("review")}),
  z.strictObject({operation:z.literal("create"),arrive:z.string(),departure:z.string(),acknowledgeCandidates:z.literal(true)}),
  z.strictObject({operation:z.literal("edit"),id:nat,arrive:z.string(),departure:z.string(),current:z.unknown(),fields:z.array(z.string())})
 ])
});
export function buildImportReviewPlan(raw:unknown,opts:unknown){
 const o=options.parse(opts);
 const validation=validateTourDraft(raw);
 if(!validation.valid)return {status:"invalid" as const,validation,requiresConfirmation:true};
 const {tour}=raw as {tour:{code:string|null;arrival:string|null;departure:string|null}};
 const match=matchTourDraft({calendar:o.calendar,...tour},o.candidates,o.scanComplete);
 const base={validation,match,retainedDraft:structuredClone(raw),requiresConfirmation:true};
 if(o.decision.operation==="review")return {...base,status:"needs_decision" as const};
 if(!o.scanComplete)return {...base,status:"needs_complete_scan" as const};
 const d=o.decision;
 if(d.operation==="edit"&&!match.matches.some(m=>m.id===d.id))throw Error("Target not in reviewed candidates");
 const summary=d.operation==="create"?prepareTourCreate(raw,{calendar:o.calendar,arrive:d.arrive,departure:d.departure}):prepareTourEdit(raw,{calendar:o.calendar,id:d.id,arrive:d.arrive,departure:d.departure,current:d.current,fields:d.fields});
 return {...base,status:"unsaved_plan" as const,summary,routeStage:{status:"blocked_until_summary_verified" as const},requiresFreshRead:true};
}
