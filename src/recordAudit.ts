import {z} from "zod";

const nat=z.string().regex(/^(0|[1-9][0-9]{0,19})$/);
const positive=z.string().regex(/^[1-9][0-9]{0,19}$/);
const page=nat.refine(v=>BigInt(v)<=100n);
const limit=positive.refine(v=>BigInt(v)<=50n);
const list=(kind:"tours_v2"|"activities"|"appointments")=>z.strictObject({kind:z.literal(kind),calendar:positive,cursor:nat.optional(),limit:limit.optional()});
export const auditInput=z.discriminatedUnion("kind",[
 z.strictObject({kind:z.literal("calendars"),cursor:z.string().regex(/^(0|[1-9][0-9]{0,2})$/).optional()}),
 z.strictObject({kind:z.literal("calendar_events"),calendar:positive,start:nat,end:nat,page:page.optional()}),
 z.strictObject({kind:z.literal("tour_v1"),calendar:positive,id:positive}),
 z.strictObject({kind:z.literal("tour_v2"),calendar:positive,id:positive}),
 list("tours_v2"),list("activities"),list("appointments")
]);
type Scope=z.infer<typeof auditInput>;
type Finding={severity:"error"|"warning"|"info";code:string;recordId:string|null;field:string;message:string};
type Row=Record<string,unknown>;
const object=(v:unknown):v is Row=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const decimal=(v:unknown)=>typeof v==="bigint"?String(v):typeof v==="string"?v:"";
const integer=(v:unknown)=>/^(0|[1-9][0-9]{0,19})$/.test(decimal(v))?BigInt(decimal(v)):null;
const text=(v:unknown)=>typeof v==="string"&&v.trim().length>0;
const unix=(v:unknown)=>{const n=integer(v);return n!==null&&n<=8640000000000n?Number(n):null};
const variant=(v:unknown)=>object(v)&&Object.keys(v).length===1?Object.keys(v)[0]:"";
const zone=(v:unknown)=>{try{return typeof v==="string"&&!!v.trim()&&!!new Intl.DateTimeFormat("en",{timeZone:v})}catch{return false}};
const localDate=(seconds:number,tz:string)=>{
 const p=new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(seconds*1000);
 return ["year","month","day"].map(k=>p.find(x=>x.type===k)?.value).join("-");
};
export const recordAuditTool={
 name:"icevent_private_audit_records",
 description:"Read-only audit of current authorized ICEvent records. Checks integrity, consistency, missing data and visible access indicators. One existing read per call: calendars, calendar_events page, tour_v1 detail including daily routes, tour_v2 detail, tours_v2/activities/appointments page. Follow nextRequest across pages. Does not verify hidden fields, all permissions, bookings or compliance and cannot create, approve or modify anything.",
 inputSchema:{...z.toJSONSchema(auditInput,{target:"draft-7"}),type:"object" as const},
 annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:true}
};

export async function auditRecords(raw:unknown,read:(name:string,args:Record<string,unknown>)=>Promise<unknown>){
 const scope=auditInput.parse(raw);
 if(scope.kind==="calendar_events"){
  const start=BigInt(scope.start),end=BigInt(scope.end);
  if(end<=start||end-start>366n*86400n)throw Error("Invalid audit interval");
 }
 const {kind,...args}=scope;
 // Fixed operation allowlist; no raw dispatcher name, credentials or write parameters.
 const result=await read("icevent_private_"+kind,args);
 return analyzeAuditRead(scope,result);
}

export function analyzeAuditRead(scope:Scope,result:unknown){
 const findings:Finding[]=[];
 let totalFindings=0;
 const totals={error:0,warning:0,info:0};
 const note=(severity:Finding["severity"],code:string,id:string|null,field:string,message:string)=>{
  totalFindings++;totals[severity]++;
  if(findings.length<1000)findings.push({severity,code,recordId:id,field,message});
 };
 const seen=new Set<string>(),checkedIds:string[]=[],tourV1Candidates:string[]=[],publicEventIds:string[]=[];
 let nextRequest:Scope|null=null,limitReached=false,checked=0,routeRowsChecked=0;
 const row=(v:unknown,requireCalendar=true)=>{
  if(!object(v))throw Error("Invalid read response");
  const id=decimal(v.id);
  // Fail closed for resource substitution. Never echo an unapproved row or identifier.
  if(requireCalendar&&"calendar" in scope&&decimal(v.calendar)!==scope.calendar)throw Error("Audit resource mismatch");
  if("id" in scope&&id!==scope.id)throw Error("Audit record mismatch");
  checked++;
  if(!/^[1-9][0-9]{0,19}$/.test(id))note("error","invalid_id",null,"id","Record ID is not a positive decimal identifier.");
  else{
   checkedIds.push(id);
   if(seen.has(id))note("error","duplicate_id",id,"id","Record ID appears more than once in this read.");
   seen.add(id);
  }
  return {v,id:/^[1-9][0-9]{0,19}$/.test(id)?id:null};
 };
 const requiredText=(v:Row,id:string|null,field:string)=>{if(!text(v[field]))note("warning","missing_text",id,field,"Expected nonblank text is missing.")};
 const counts=(v:Row,id:string|null,prefix="")=>{
  let all=true,total=0n;
  for(const k of ["adult","child","infant"]){
   const n=integer(v[k]);if(n===null){note("error","invalid_count",id,prefix+k,"Expected a nonnegative integer.");all=false}else total+=n;
  }
  if(all&&total===0n)note("warning","zero_travellers",id,prefix+"adult/child/infant","All traveller counts are zero; verify whether this is intentional.");
 };
 const state=(v:Row,id:string|null,field:string,valid:string[])=>{
  const value=variant(v[field]);if(!valid.includes(value))note("error","unknown_state",id,field,"Unexpected or missing state.");
  return value;
 };
 const times=(v:Row,id:string|null,startKey:string,endKey:string)=>{
  const start=unix(v[startKey]),end=unix(v[endKey]);
  if(start===null||end===null)note("error","invalid_time",id,start===null?startKey:endKey,"Invalid Unix timestamp.");
  else if(end<start)note("error","reversed_time",id,endKey,"End precedes start.");
  else if(end===start)note("warning","zero_duration",id,endKey,"Start and end are identical; verify intent.");
  if(!zone(v.tz))note("error","invalid_timezone",id,"tz","Timezone is missing or not recognized.");
  return {start,end};
 };
 const tourV2=(raw:unknown)=>{
  const {v,id}=row(raw);requiredText(v,id,"code");requiredText(v,id,"title");
  state(v,id,"status",["draft","confirmed","operating","completed","cancelled","archived"]);
  counts(object(v.travellers)?v.travellers:{},id,"travellers.");
 };
 const paged=(raw:unknown)=>{
  if(!object(raw)||!Array.isArray(raw.items)||!Object.hasOwn(raw,"nextCursor"))throw Error("Invalid page");
  const next=raw.nextCursor===null?null:decimal(raw.nextCursor);
  if(next!==null){
   if(!/^(0|[1-9][0-9]{0,19})$/.test(next)||next===("cursor" in scope?scope.cursor??"0":"0")||(scope.kind==="calendars"&&!/^(0|[1-9][0-9]{0,2})$/.test(next))){
    note("error","invalid_cursor",null,"nextCursor","Pagination did not advance or returned an invalid cursor.");limitReached=true;
   }else if("cursor" in scope||["calendars","activities","appointments"].includes(scope.kind))nextRequest={...scope,cursor:next} as Scope;
  }
  return raw.items;
 };
 switch(scope.kind){
  case "calendars":
   for(const item of paged(result)){
    const {v,id}=row(item,false);requiredText(v,id,"name");
    if(!["viewer","editor","admin"].includes(String(v.role)))note("error","unknown_role",id,"role","Unrecognized calendar role.");
   }
   break;
  case "calendar_events":{
   if(!Array.isArray(result))throw Error("Invalid event page");
   for(const item of result){
    const {v,id}=row(item);requiredText(v,id,"title");
    const type=state(v,id,"etype",["common","activity","appointment","schedule","itinerary"]);
    const {start,end}=times(v,id,"start","end");
    if(start!==null&&end!==null&&(BigInt(end)<BigInt(scope.start)||BigInt(start)>=BigInt(scope.end)))note("warning","outside_requested_range",id,"start/end","Event appears outside the requested interval; verify filtering conventions.");
    if(typeof v.ispublic!=="boolean")note("error","invalid_visibility",id,"ispublic","Visibility flag is missing or invalid.");
    if(id&&v.ispublic===true)publicEventIds.push(id);
    if(id&&type==="itinerary")tourV1Candidates.push(id);
   }
   if(result.length){
    const p=Number(scope.page??"0");
    if(p<100)nextRequest={...scope,page:String(p+1)};
    else {limitReached=true;note("warning","page_cap",null,"page","Reached the read page cap; audit is incomplete.");}
   }
   break;
  }
  case "tour_v1":{
   if(!object(result)||!Array.isArray(result.itinerary))throw Error("Invalid tour response");
   const {v,id}=row(result.overview);
   requiredText(v,id,"code");counts(v,id);
   const {start,end}=times(v,id,"arrive","departure");
   const days=integer(v.days);
   if(days===null||days===0n)note("error","invalid_day_count",id,"days","Tour duration must be a positive integer.");
   else if(days>366n)note("warning","unusual_day_count",id,"days","Tour duration exceeds 366 days; verify reasonableness.");
   if(days!==null&&start!==null&&end!==null&&end>=start&&zone(v.tz)){
    try{
     const a=Date.parse(localDate(start,v.tz as string)),b=Date.parse(localDate(end,v.tz as string));
     if(Number.isFinite(a)&&Number.isFinite(b)&&BigInt((b-a)/86400000+1)!==days)note("warning","date_day_count_mismatch",id,"days","Declared days differ from inclusive local calendar dates. Verify the business convention.");
    }catch{note("warning","date_check_unavailable",id,"days","Could not compare local dates.");}
   }
   const seenDays=new Set<string>();
   for(const route of result.itinerary){
    if(!object(route)||decimal(route.id)!==scope.id)throw Error("Audit route target mismatch");
    routeRowsChecked++;
    const day=integer(route.day),field="itinerary.day";
    if(day===null||day===0n||(days!==null&&day>days))note("error","route_day_out_of_range",id,field,"Route day is invalid or outside the declared tour duration.");
    if(day!==null&&day>0n){
     const key=String(day);
     if(seenDays.has(key))note("error","duplicate_route_day",id,field,"Multiple itinerary rows use day "+key+".");
     if(days===null||day<=days)seenDays.add(key);
     for(const k of ["from","to"])if(!text(route[k]))note("warning","missing_route_endpoint",id,"itinerary."+key+"."+k,"Route endpoint is missing; check operational completeness.");
    }
   }
   if(days!==null&&days>0n&&BigInt(seenDays.size)<days)note("warning","missing_itinerary_days",id,"itinerary","Only "+seenDays.size+" distinct in-range days are present for "+days+" declared days. Some tours may still be in planning.");
   break;
  }
  case "tour_v2":tourV2(result);break;
  case "tours_v2":{
   if(!Array.isArray(result))throw Error("Invalid tour page");
   for(const item of result){
    tourV2(item);
    const id=object(item)?integer(item.id):null;
    if(id!==null&&id<=BigInt(scope.cursor??"0"))note("error","record_before_cursor",String(id),"id","Returned tour ID does not advance the requested exclusive cursor.");
   }
   if(result.length){
    const last=decimal((result[result.length-1] as Row).id);
    if(!/^[1-9][0-9]{0,19}$/.test(last)||BigInt(last)<=BigInt(scope.cursor??"0")){limitReached=true;note("error","invalid_cursor",null,"cursor","Tour pagination did not advance.");}
    else nextRequest={...scope,cursor:last};
   }
   break;
  }
  case "activities":
  case "appointments":{
   const states=scope.kind==="activities"?["draft","active","completed","cancelled","archived"]:["proposed","confirmed","completed","cancelled"];
   for(const item of paged(result)){const {v,id}=row(item);requiredText(v,id,"title");state(v,id,"status",states);}
   break;
  }
 }
 if(publicEventIds.length)note("info","public_visibility",null,"ispublic","These events are marked public. Verify against organizational publication policy; public does not itself mean unauthorized.");
 const limitations=[
  "Only fields returned by the existing authorized read interface were checked.",
  "No records changed. This is not an authorization, penetration-test, legal or compliance certification.",
  ...(scope.kind==="calendars"?["Roles are the current user's returned roles, not a complete member or ACL audit."]:[]),
  ...(scope.kind==="calendar_events"?["Contracts are excluded; V1 itinerary event IDs are candidates that need separate detail checks."]:[]),
  ...(scope.kind==="tour_v1"?["Hotel, restaurant, supplier, vehicle, guide, payment and booking details are not exposed by this read."]:[]),
  ...(["tour_v2","tours_v2","activities","appointments"].includes(scope.kind)?["Only summary fields are exposed; schedules, booking capacity, participants and detailed operational records are not audited."]:[]),
  ...(nextRequest||limitReached?["Audit scope is incomplete; continue pagination or report the limitation."]:[]),
  ...(totalFindings>findings.length?["Findings are truncated; counts include all findings."]:[])
 ];
 return {status:"audit_only",scope,checked,routeRowsChecked,checkedIds,tourV1Candidates,publicEventIds,
  findingCounts:totals,findings,truncatedFindings:totalFindings>findings.length,nextRequest,limitReached,
  coverage:nextRequest||limitReached?"partial_page":"returned_scope_only",limitations,requiresHumanReview:true};
}
