import {privateTools} from "./readDispatcher.js";
export function iceauthReader({issuer,key,token,resources,fetcher=fetch}:{issuer:string;key:string;token:string;resources:string[];fetcher?:typeof fetch}){
 const url=new URL(issuer);
 if(url.protocol!=="https:"||url.origin!==issuer||!/^[A-Za-z0-9_-]{43}$/.test(key)||Buffer.from(key,"base64url").toString("base64url")!==key)throw Error("Unavailable");
 return Object.assign(async(name:string,args:Record<string,unknown>)=>{
  const schema=privateTools.find(t=>t.name===name)?.inputSchema;
  if(!schema||!args||typeof args!=="object"||Array.isArray(args)||schema.required.some(k=>!Object.hasOwn(args,k))||Object.entries(args).some(([k,v])=>!Object.hasOwn(schema.properties,k)||typeof v!=="string"||!/^(0|[1-9][0-9]{0,19})$/.test(v)))throw Error("Unavailable");
  const {calendar,...input}=args;
  if(!resources.includes("calendar:"+calendar))throw Error("Unavailable");
  try{
   const response=await fetcher(issuer+"/internal/read",{method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(55000),headers:{"content-type":"application/json",authorization:"Bearer "+token,"x-iceauth-service-key":key},body:JSON.stringify({calendar,operation:name.slice("icevent_private_".length),input})});
   if(!response.ok)throw Error();
   const data=await response.json();
   if(!data||typeof data!=="object"||!Object.hasOwn(data,"result")||!("result" in data))throw Error();
   return data.result as Awaited<ReturnType<ReturnType<typeof import("./readDispatcher.js").readDispatcher>>>;
  }catch{throw Error("Unavailable")}
 },{remoteReadOnly:true as const});
}
