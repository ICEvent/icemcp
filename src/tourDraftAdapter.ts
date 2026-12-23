import {z} from "zod";
import {validateTourDraft} from "./tourDraft.js";
import {input} from "./tourPreview.js";

const optionsSchema=z.strictObject({
 calendar:z.string().regex(/^[1-9][0-9]{0,19}$/),
 arrive:z.string().regex(/^[1-9][0-9]{0,10}$/),
 departure:z.string().regex(/^[1-9][0-9]{0,10}$/)
});
export function prepareTourCreate(raw:unknown, options:unknown){
 const validation=validateTourDraft(raw);
 if(!validation.valid)throw Error("Invalid draft");
 const o=optionsSchema.parse(options);
 const d=raw as {tour:{code:string|null;arrival:string|null;departure:string|null;timezone:string|null;adult:number|null;child:number|null;infant:number|null};days:Array<Record<string,unknown>>};
 const t=d.tour;
 if(!t.code?.trim()||!t.arrival||!t.departure||!t.timezone||t.adult===null||t.child===null||t.infant===null)throw Error("Missing summary fields");
 const fmt=new Intl.DateTimeFormat("en-CA",{timeZone:t.timezone,year:"numeric",month:"2-digit",day:"2-digit"});
 const local=(s:string)=>{
  const parts=fmt.formatToParts(Number(s)*1000);
  return ["year","month","day"].map(k=>parts.find(p=>p.type===k)?.value).join("-");
 };
 if(local(o.arrive)!==t.arrival||local(o.departure)!==t.departure||BigInt(o.departure)<=BigInt(o.arrive))throw Error("Confirmed times do not match draft");
 const days=(Date.parse(t.departure)-Date.parse(t.arrival))/86400000+1;
 const args=input.parse({calendar:o.calendar,draft:{operation:"create",values:{code:t.code,arrive:o.arrive,departure:o.departure,tz:t.timezone,days:String(days),adult:String(t.adult),child:String(t.child),infant:String(t.infant)}}});
 return {status:"unsaved" as const,args,warnings:validation.warnings,retainedDraft:structuredClone(raw),deferredFields:["days","issues","source"],requiresConfirmation:true};
}
export function prepareTourRoutes(raw:unknown,options:unknown){
 const validation=validateTourDraft(raw);
 if(!validation.valid)throw Error("Invalid draft");
 const o=z.strictObject({calendar:z.string().regex(/^[1-9][0-9]{0,19}$/),id:z.string().regex(/^[1-9][0-9]{0,19}$/)}).parse(options);
 const d=raw as {days:Array<{day:number;date:string|null;from:string|null;via:string|null;to:string|null}>};
 if(d.days.some(r=>!r.date||!r.from?.trim()||!r.to?.trim()))throw Error("Missing route fields");
 const args=input.parse({calendar:o.calendar,draft:{operation:"import",id:o.id,routes:d.days.map(r=>({day:r.day,from:r.from,via:r.via??undefined,to:r.to}))}});
 return {status:"unsaved" as const,args,warnings:validation.warnings,retainedDraft:structuredClone(raw),deferredFields:["hotel","restaurant","vehicle","guide","driver","bookingNotes","sourceReference","source","issues","tour","days.date"],requiresConfirmation:true};
}

export function prepareTourEdit(raw:unknown,options:unknown){
 const o=optionsSchema.extend({
  id:z.string().regex(/^[1-9][0-9]{0,19}$/),
  current:z.strictObject({calendar:z.string(),id:z.string(),code:z.string(),arrive:z.string(),departure:z.string(),tz:z.string(),days:z.string(),adult:z.string(),child:z.string(),infant:z.string()}),
  fields:z.array(z.enum(["code","arrive","departure","days","adult","child","infant"])).min(1)
 }).parse(options);
 if(o.current.calendar!==o.calendar||o.current.id!==o.id)throw Error("Target mismatch");
 const prepared=prepareTourCreate(raw,{calendar:o.calendar,arrive:o.arrive,departure:o.departure});
 if(prepared.args.draft.operation!=="create")throw Error("Invalid operation");
 const values=prepared.args.draft.values;
 if(values.tz!==o.current.tz)throw Error("Timezone change unsupported");
 const changes=Object.fromEntries([...new Set(o.fields)].filter(k=>values[k]!==o.current[k]).map(k=>[k,values[k]]));
 if(!Object.keys(changes).length)throw Error("No selected changes");
 const combined={...o.current,...changes};
 if(combined.arrive!==values.arrive||combined.departure!==values.departure||combined.days!==values.days)throw Error("Review date and day changes together");
 const args=input.parse({calendar:o.calendar,draft:{operation:"edit",id:o.id,values:changes}});
 return {...prepared,args,reviewedSnapshot:structuredClone(o.current),requiresFreshRead:true};
}
