import {eventArguments,eventDetailTool,isEventWriteTool} from './eventTools.js';
import {componentTools,validComponentField} from "./componentTools.js";
import {privateTools} from "./readDispatcher.js";
export const calendarDiscoveryTool = {
 name:"icevent_private_calendars",
 description:"List calendars explicitly authorized by the current grant. Read-only. Use returned nextCursor to continue, even if items is empty.",
 inputSchema:{type:"object" as const,additionalProperties:false,required:[] as string[],properties:{cursor:{type:"string",pattern:"^(0|[1-9][0-9]{0,2})$"}}}
};
export function iceauthReader({issuer,key,token,resources,allowEventWrite=false,eventWriteCalendar,eventWriteChallenge,fetcher=fetch}:{issuer:string;key:string;token:string;resources:string[];allowEventWrite?:boolean;eventWriteCalendar?:string;eventWriteChallenge?:string;fetcher?:typeof fetch}){
 const url=new URL(issuer);
 if(url.protocol!=="https:"||url.origin!==issuer||!/^[A-Za-z0-9_-]{43}$/.test(key)||Buffer.from(key,"base64url").toString("base64url")!==key)throw Error("Unavailable");
 return Object.assign(async(name:string,args:Record<string,unknown>)=>{
  const discovery=name===calendarDiscoveryTool.name;
  const eventDetail=name===eventDetailTool.name, eventWrite=isEventWriteTool(name);
  if(eventWrite&&(!allowEventWrite||(eventWriteCalendar!==undefined&&args?.calendar!==eventWriteCalendar)))throw Error("Unavailable");
  if(eventDetail||eventWrite)eventArguments(name,args);
  const schema=discovery?calendarDiscoveryTool.inputSchema:[...privateTools,...componentTools].find(t=>t.name===name)?.inputSchema;
  if(!eventDetail&&!eventWrite&&(!schema||!args||typeof args!=="object"||Array.isArray(args)||schema.required.some(k=>!Object.hasOwn(args,k))||Object.entries(args).some(([k,v])=>!Object.hasOwn(schema.properties,k)||typeof v!=="string"||!(componentTools.some(t=>t.name===name)?validComponentField(name,k,v):/^(0|[1-9][0-9]{0,19})$/.test(v)))))throw Error("Unavailable");
  const {calendar,...input}=args;
  if(discovery? (input.cursor!==undefined&&!/^(0|[1-9][0-9]{0,2})$/.test(String(input.cursor))):!resources.includes("calendar:"+calendar))throw Error("Unavailable");
  let stage="fetch";
  const started=Date.now();
  try{
   const response=await fetcher(issuer+(eventWrite?"/internal/event-write":"/internal/read"),{method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(55000),headers:{"content-type":"application/json",authorization:"Bearer "+token,"x-iceauth-service-key":key},body:JSON.stringify({calendar:discovery?null:calendar,operation:name.slice("icevent_private_".length),input})});
   if(!response.ok){stage="http_"+response.status;throw Error();}
   stage="response";
   const data=await response.json();
   if(!data||typeof data!=="object"||!Object.hasOwn(data,"result")||!("result" in data))throw Error();
   return data.result as Awaited<ReturnType<ReturnType<typeof import("./readDispatcher.js").readDispatcher>>>;
  }catch{if(process.env.ICEAUTH_READ_DIAGNOSTICS==="true")console.warn(JSON.stringify({component:"iceauth-reader",stage,elapsedMs:Date.now()-started}));throw Error("Unavailable")}
 },{remoteReadOnly:true as const,remoteEventWrite:allowEventWrite,remoteEventWriteCalendar:eventWriteCalendar,remoteEventWriteChallenge:eventWriteChallenge});
}
