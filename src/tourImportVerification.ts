import {z} from "zod";
import {prepareTourRoutes} from "./tourDraftAdapter.js";
const nat=z.string().regex(/^[1-9][0-9]{0,19}$/);
const snapshot=z.strictObject({calendar:nat,id:nat,code:z.string(),arrive:z.string(),departure:z.string(),tz:z.string(),days:z.string(),adult:z.string(),child:z.string(),infant:z.string()});
export function verifySummary(expected:unknown,actual:unknown){
 const e=snapshot.parse(expected),a=snapshot.parse(actual);
 const differences=Object.keys(e).filter(k=>e[k as keyof typeof e]!==a[k as keyof typeof a]);
 return {verified:differences.length===0,differences};
}
export function prepareVerifiedRoutes(raw:unknown,expected:unknown,actual:unknown,existingDays:unknown){
 const result=verifySummary(expected,actual);
 if(!result.verified)return {status:"summary_mismatch" as const,...result};
 const target=snapshot.parse(actual);
 const prepared=prepareTourRoutes(raw,{calendar:target.calendar,id:target.id});
 if(prepared.args.draft.operation!=="import")throw Error("Invalid operation");
 const source=raw as {tour:{code:string|null;arrival:string|null;departure:string|null;timezone:string|null}};
 const fmt=new Intl.DateTimeFormat("en-CA",{timeZone:target.tz,year:"numeric",month:"2-digit",day:"2-digit"});
 const local=(s:string)=>{const p=fmt.formatToParts(Number(s)*1000);return ["year","month","day"].map(k=>p.find(x=>x.type===k)?.value).join("-")};
 if(source.tour.code?.trim()!==target.code||source.tour.timezone!==target.tz||source.tour.arrival!==local(target.arrive)||source.tour.departure!==local(target.departure))throw Error("Draft target mismatch");
 const occupied=new Set(z.array(z.number().int().min(1).max(999)).parse(existingDays));
 const conflicts=prepared.args.draft.routes.filter(r=>occupied.has(r.day)||r.day>Number(target.days)).map(r=>r.day);
 if(conflicts.length)return {status:"route_conflict" as const,conflicts};
 return {status:"unsaved_routes" as const,prepared,reviewedSnapshot:target,requiresFreshRead:true};
}

const routeRow=z.strictObject({day:z.number().int().min(1).max(999),from:z.string(),via:z.string().optional(),to:z.string()});
export function verifyImportedRoutes(expected:unknown,actual:unknown){
 const target=z.strictObject({id:nat,calendar:nat,rows:z.array(routeRow).min(1).max(366)}).parse(expected);
 const plan=target.rows;
 if(new Set(plan.map(r=>r.day)).size!==plan.length)throw Error("Duplicate planned day");
 if(actual===null)return {status:"unknown" as const,retryAutomatically:false};
 const read=z.strictObject({id:nat,calendar:nat,rows:z.array(routeRow)}).parse(actual);
 if(read.id!==target.id||read.calendar!==target.calendar)throw Error("Read-back target mismatch");
 const matched:number[]=[],missing:number[]=[],conflicts:number[]=[];
 for(const row of plan){
  const found=read.rows.filter(r=>r.day===row.day);
  if(!found.length)missing.push(row.day);
  else if(found.length!==1||found[0].from!==row.from||found[0].to!==row.to||(found[0].via??"")!==(row.via??""))conflicts.push(row.day);
  else matched.push(row.day);
 }
 const status=conflicts.length?"conflict":missing.length?(matched.length?"partial":"not_observed"):"verified";
 return {status,matched,missing,conflicts,retryAutomatically:false};
}
