import {z} from "zod";
import {tourDraftSchema} from "./tourDraft.js";
import {validateDraftRequest} from "./tourDraftTool.js";

const positive=z.string().regex(/^[1-9][0-9]{0,19}$/);
const natural=z.preprocess(v=>typeof v==="bigint"?String(v):v,z.string().regex(/^(0|[1-9][0-9]{0,19})$/));
const request=z.strictObject({calendar:positive,id:positive,draft:tourDraftSchema});
const summary=z.object({calendar:natural,id:natural,code:z.string(),arrive:natural,departure:natural,
 tz:z.string(),days:natural,adult:natural,child:natural,infant:natural});
const row=z.object({id:natural,day:natural,from:z.string(),via:z.string(),to:z.string()});
const saved=z.object({overview:summary,itinerary:z.array(row).max(366)});
type Value=string|null;

export const compareDraftTool={
 name:"icevent_private_compare_tour_draft",
 description:"Read one authorized Calendar Tour V1 by confirmed candidate event ID and compare it with an unsaved Tour Draft v1. Returns field and day differences, including unknown source values and unassessed operational fields. Never selects a tour automatically, writes, creates a proposal or validates bookings.",
 inputSchema:{...z.toJSONSchema(request,{target:"draft-7"}),type:"object" as const},
 annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:true}
};
function difference(current:Value,draft:Value){
 return {current,draft,status:draft===null?"source_unknown":current===null?"draft_only":current===draft?"same":"different"};
}
const known=(v:string|null)=>v===null||!v.trim()?null:v;
function localDate(seconds:string,tz:string){
 if(BigInt(seconds)>253402300799n)throw Error("Invalid saved date");
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(Number(seconds)*1000);
 return z.iso.date().parse(["year","month","day"].map(k=>parts.find(p=>p.type===k)?.value).join("-"));
}

export async function compareTourDraft(raw:unknown,read:(name:string,args:Record<string,unknown>)=>Promise<unknown>){
 if(Buffer.byteLength(JSON.stringify(raw))>2*1024*1024)throw Error("Request too large");
 const {calendar,id,draft}=request.parse(raw);
 const validation=validateDraftRequest({draft});
 if(!validation.valid)return {status:"invalid_draft",validation,requiresConfirmation:true};
 // Exactly one existing scoped read; never forward the customer's source file to ICEAuth.
 const result=saved.parse(await read("icevent_private_tour_v1",{calendar,id}));
 const current=result.overview;
 if(current.calendar!==calendar||current.id!==id||BigInt(current.departure)<BigInt(current.arrive)||BigInt(current.days)<1n||BigInt(current.days)>366n)throw Error("Invalid saved tour");
 const arrival=localDate(current.arrive,current.tz),departure=localDate(current.departure,current.tz);
 const existingDays=new Map<number,z.infer<typeof row>>();
 for(const r of result.itinerary){
  if(r.id!==id||BigInt(r.day)<1n||BigInt(r.day)>BigInt(current.days)||existingDays.has(Number(r.day)))throw Error("Invalid saved itinerary");
  existingDays.set(Number(r.day),r);
 }
 const t=draft.tour;
 const dayCount=t.arrival&&t.departure?String((Date.parse(t.departure)-Date.parse(t.arrival))/86400000+1):null;
 const summary={
  code:difference(known(current.code),known(t.code)),
  arrival:difference(arrival,t.arrival),
  departure:difference(departure,t.departure),
  timezone:difference(current.tz,known(t.timezone)),
  days:difference(current.days,dayCount),
  adult:difference(current.adult,t.adult===null?null:String(t.adult)),
  child:difference(current.child,t.child===null?null:String(t.child)),
  infant:difference(current.infant,t.infant===null?null:String(t.infant))
 };
 const proposedDays=new Map(draft.days.map(r=>[r.day,r]));
 const routes=[...new Set([...existingDays.keys(),...proposedDays.keys()])].sort((a,b)=>a-b).map(day=>{
  const c=existingDays.get(day),d=proposedDays.get(day);
  return {day,status:!d?"source_missing":!c?"draft_only":"both",
   sourceDate:d?.date??null,sourceReference:d?.sourceReference??null,
   from:difference(c?.from??null,known(d?.from??null)),
   via:difference(c?.via??null,known(d?.via??null)),
   to:difference(c?.to??null,known(d?.to??null))};
 });
 const reviewNotes=[
  ...(summary.code.status!=="same"?["Tour code is different or unknown; confirm the selected record."]:[]),
  ...(summary.arrival.status!=="same"||summary.departure.status!=="same"||summary.timezone.status!=="same"?
   ["Dates or timezone differ or are unknown. Routes are aligned only by day number, not a verified matching calendar date."]:[]),
  ...(String((Date.parse(departure)-Date.parse(arrival))/86400000+1)!==current.days?
   ["Saved day count differs from its inclusive local date range. Review before any import."]:[]),
 ];
 return {status:"unsaved_comparison",calendar,id,source:draft.source,validation,summary,routes,
  reviewNotes,uncomparedFields:["exact arrival/departure times","route dates (not stored in read rows)","hotel","restaurant","vehicle","guide","driver","bookingNotes","supplier/payment/booking records"],
  limitations:["Only the explicitly selected Tour V1 and returned summary and route fields were checked.",
   "Blank or absent source values mean unknown, not an instruction to clear saved values.",
   "Draft-only and source-missing days are review indicators, not instructions to insert or delete.",
   "Dates are local calendar dates (saved tour timezone), counts are decimal strings; exact times are not compared.",
   "No writes or approval performed. Candidate uniqueness is not established."],requiresConfirmation:true};
}
