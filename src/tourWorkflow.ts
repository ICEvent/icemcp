import { Actor, HttpAgent, type Identity } from "@icp-sdk/core/agent";
import { IDL as I } from "@icp-sdk/core/candid";
import { createHash } from "node:crypto";
import { ICEVENT_CANISTER_ID } from "./canisters/icevent.js";
import { verifySummary, verifyImportedRoutes } from "./tourImportVerification.js";
import { input, preview, previewTool } from "./tourPreview.js";

const n=I.Nat,t=I.Text,f=I.Float64;
const person=I.Record({name:t,phone:I.Opt(t)});
const fields={code:t,description:t,location:t,arrive:n,departure:n,tz:t,days:n,
  adult:n,child:n,infant:n,guide:person,driver:person,op:t};
const tour=I.Record(fields);
const contact=I.Record({code:t,name:t,phone:t,fax:t,address:t,city:t,province:t,country:t,postcode:t});
const payment={contact,paytype:n,paynumber:t,amount:f};
const restaurant=I.Record({...payment,padult:f,pchild:f,cadult:n,cchild:n,count:n});
const hotel=I.Record({...payment,psingle:f,pdouble:f,ptriple:f,pquadruple:f,
  csingle:n,cdouble:n,ctriple:n,cquadruple:n});
const routes=I.Vec(I.Record({id:n,day:n,from:t,via:t,to:t,memos:I.Vec(t),
  hotel,breakfast:restaurant,lunch:restaurant,dinner:restaurant,admissions:I.Vec(restaurant)}));
const action=I.Variant({CreateTour:tour,EditTour:I.Record({id:n,values:tour}),ImportItineraries:routes});
const flags=(...keys:string[])=>I.Variant(Object.fromEntries(keys.map(k=>[k,I.Null])));
const request=I.Record({id:n,user:I.Principal,calendar:n,action,expires:I.Int,
  status:flags("pending","claimed","cancelled","reportedSuccess","reportedFailure")});
const result=(ok:I.Type)=>I.Variant({ok,err:t});
export const agentIDL=()=>I.Service({
  proposeTourV1:I.Func([n,action],[result(request)],[]),
  getMyTourProposalsV1:I.Func([n],[I.Vec(request)],["query"]),
  transitionTourV1:I.Func([n,n,flags("confirmAndClaim","cancel","reportSuccess","reportFailure")],[result(request)],[])
});
export const coreIDL=()=>I.Service({
  getTour:I.Func([n],[I.Opt(I.Record({...fields,id:n,calendar:n,
    location:I.Variant({address:t,url:t,geo:t})}))],["query"]),
  getItineries:I.Func([n],[routes],["query"]),
  createTour:I.Func([n,tour],[result(n)],[]),
  editTour:I.Func([I.Record({...fields,id:n})],[result(n)],[]),
  addMutiItineraries:I.Func([routes],[result(n)],[])
});
type Person={name:string;phone:[]|[string]};
type Tour={code:string;description:string;location:string;arrive:bigint;departure:bigint;days:bigint;tz:string;adult:bigint;child:bigint;infant:bigint;guide:Person;driver:Person;op:string};
type Day={id:bigint;day:bigint;from:string;to:string;via:string};
type Action={CreateTour:Tour}|{EditTour:{id:bigint;values:Tour}}|{ImportItineraries:Day[]};
type Request={id:bigint;calendar:bigint;action:Action;expires:bigint;status:Record<string,null>};
type Result<T>=Promise<{ok:T}|{err:string}>;
type Agent={proposeTourV1(c:bigint,a:Action):Result<Request>;getMyTourProposalsV1(c:bigint):Promise<Request[]>;transitionTourV1(id:bigint,c:bigint,s:Record<string,null>):Result<Request>};
type Core={getTour(id:bigint):Promise<(Omit<Tour,"location">&{id:bigint;calendar:bigint;location:Record<string,string>})[]>;getItineries(id:bigint):Promise<Day[]>;createTour(c:bigint,t:Tour):Result<bigint>;editTour(t:Tour&{id:bigint}):Result<bigint>;addMutiItineraries(rows:Day[]):Result<bigint>};
export const proposalTool:typeof previewTool={...previewTool,name:"icevent_private_propose_tour_v1",
  description:"Submit a pending V1 proposal for browser review. No direct write. Create without routes, edit summary fields, or import routes with empty booking details."};
const json=(x:unknown)=>JSON.stringify(x,(_,v)=>typeof v==="bigint"?String(v):v);
export function signedWorkflow(calendar:string,identity:Identity) {
  const agent=new HttpAgent({identity,host:"https://ic0.app"});
  return workflow(calendar,Actor.createActor<Agent>(agentIDL,{agent,canisterId:"owctf-4qaaa-aaaak-qaahq-cai"}),
    Actor.createActor<Core>(coreIDL,{agent,canisterId:ICEVENT_CANISTER_ID}));
}
export function workflow(calendar:string,agent:Agent,core:Core) {
  const cid=BigInt(calendar);
  async function existing(id:bigint) {
    const [row]=await core.getTour(id);
    if (!row || row.calendar!==cid || row.id!==id || !("address" in row.location)) throw Error();
    const {calendar:_,id:__,location,...rest}=row;
    return {...rest,location:location.address};
  }
  async function propose(args:unknown, reviewedSnapshot?:unknown) {
    const {draft}=input.parse(args);
    const view=await preview(args,[calendar],core);
    const v=view.values;
    const summary={...v,arrive:BigInt(v.arrive),departure:BigInt(v.departure),days:BigInt(v.days),
      adult:BigInt(v.adult),child:BigInt(v.child),infant:BigInt(v.infant)};
    const person={name:"",phone:[] as []};
    const checkSnapshot=(id:bigint,old:Tour)=>{
      if(reviewedSnapshot===undefined)return;
      const actual={calendar,id:String(id),code:old.code,arrive:String(old.arrive),departure:String(old.departure),tz:old.tz,days:String(old.days),adult:String(old.adult),child:String(old.child),infant:String(old.infant)};
      if(!verifySummary(reviewedSnapshot,actual).verified)throw Error("Reviewed summary changed");
    };
    let payload:Action;
    if (draft.operation==="create") {
      if (draft.routes || reviewedSnapshot!==undefined) throw Error();
      payload={CreateTour:{...summary,guide:person,driver:person,description:"",location:"",op:""}};
    } else if (draft.operation==="edit") {
      const id=BigInt(draft.id), old=await existing(id);
      checkSnapshot(id,old);
      if (old.tz!==summary.tz) throw Error();
      const values={...old};
      for (const key of Object.keys(draft.values)) Object.assign(values,{[key]:Reflect.get(summary,key)});
      if (values.departure<=values.arrive) throw Error();
      payload={EditTour:{id,values}};
    } else {
      if(reviewedSnapshot!==undefined)checkSnapshot(BigInt(draft.id),await existing(BigInt(draft.id)));
      if (view.daily.some(d=>d.conflict)) throw Error();
      const contact={code:"",name:"",phone:"",fax:"",address:"",city:"",province:"",country:"",postcode:""};
      const pay={contact,paytype:0n,paynumber:"",amount:0};
      const meal={...pay,padult:0,pchild:0,cadult:0n,cchild:0n,count:0n};
      const hotel={...pay,psingle:0,pdouble:0,ptriple:0,pquadruple:0,csingle:0n,cdouble:0n,ctriple:0n,cquadruple:0n};
      payload={ImportItineraries:view.daily.map(({proposed:r})=>({...r,id:BigInt(draft.id),day:BigInt(r.day),
        via:r.via??"",hotel,breakfast:meal,lunch:meal,dinner:meal,memos:[],admissions:[]}))};
    }
    const r=await agent.proposeTourV1(cid,payload);
    if (!("ok" in r)) throw Error();
    return {status:"pending",calendar,id:String(r.ok.id),expiresNs:String(r.ok.expires)};
  }
  async function review(p:Request) {
    if (p.calendar!==cid || !("pending" in p.status) || p.expires<=BigInt(Date.now())*1000000n) throw Error();
    const a=p.action;
    let before;
    if ("EditTour" in a) {
      before=await existing(a.EditTour.id);
      for (const key of ["tz","description","location","guide","driver","op"] as const) {
        if (json(before[key])!==json(a.EditTour.values[key])) throw Error();
      }
    }
    if ("ImportItineraries" in a) {
      const rows=a.ImportItineraries,id=rows[0].id;
      const tour=await existing(id);
      const days=new Set((await core.getItineries(id)).map(x=>x.day));
      for (const row of rows) {
        if (row.id!==id || row.day<1n || row.day>tour.days || days.has(row.day)) throw Error();
        days.add(row.day);
      }
      before={id,tour,days:[...days].map(String).sort()};
    }
    const data={id:p.id,calendar:cid,expires:p.expires,before,action:a};
    return {...data,digest:createHash("sha256").update(json(data)).digest("hex")};
  }
  async function manage(op:string,id?:string,digest?:string) {
    const list=(await agent.getMyTourProposalsV1(cid)).filter(p=>"pending" in p.status && p.calendar===cid);
    if (op==="list") return json(list.map(p=>({id:p.id,kind:Object.keys(p.action)[0]})));
    const p=list.find(x=>String(x.id)===id);
    if (!p) throw Error();
    const step=(key:string)=>agent.transitionTourV1(p.id,cid,{[key]:null});
    if (op==="cancel") {
      if (!("ok" in await step("cancel"))) throw Error();
      return json({status:"cancelled"});
    }
    const shown=await review(p);
    if (op==="review") return json(shown);
    if (op!=="approve" || !digest || shown.digest!==digest) throw Error();
    const claim=await step("confirmAndClaim");
    if (!("ok" in claim) || !("claimed" in claim.ok.status) || claim.ok.id!==p.id ||
        claim.ok.calendar!==cid || json(claim.ok.action)!==json(p.action)) throw Error();
    // Re-read after claiming, before any business mutation.
    try {
      const latest=await review({...claim.ok,status:{pending:null}});
      if(latest.digest!==shown.digest)throw Error("Review changed after claim");
    } catch {
      let reported=false;
      try { reported="ok" in await step("reportFailure"); } catch {}
      return json({status:"stale_review",reported});
    }
    const a=claim.ok.action;
    let result;
    try {
      result="CreateTour" in a ? await core.createTour(cid,a.CreateTour)
        : "EditTour" in a ? await core.editTour({...a.EditTour.values,id:a.EditTour.id})
        : await core.addMutiItineraries(a.ImportItineraries);
    } catch { return json({status:"unknown"}); }
    const ok="ok" in result;
    let reported=false;
    try { reported="ok" in await step(ok?"reportSuccess":"reportFailure"); } catch {}
    let verification:unknown={status:"not_attempted"};
    if ("ok" in result) {
      try {
        if ("ImportItineraries" in a) {
          const id=a.ImportItineraries[0].id;
          await existing(id);
          const project=(rows:Day[])=>rows.map(r=>({day:Number(r.day),from:r.from,via:r.via,to:r.to}));
          verification=verifyImportedRoutes(
            {calendar,id:String(id),rows:project(a.ImportItineraries)},
            {calendar,id:String(id),rows:project(await core.getItineries(id))});
        } else {
          const id="CreateTour" in a?result.ok:a.EditTour.id;
          const expected="CreateTour" in a?a.CreateTour:a.EditTour.values;
          const actual=await existing(id);
          const project=(r:Tour)=>({calendar,id:String(id),code:r.code,arrive:String(r.arrive),departure:String(r.departure),tz:r.tz,days:String(r.days),adult:String(r.adult),child:String(r.child),infant:String(r.infant)});
          const check=verifySummary(project(expected),project(actual));
          verification={status:check.verified?"verified":"mismatch",...check};
        }
      } catch { verification={status:"unknown"}; }
    }
    return json({status:ok?"accepted":"rejected",reported,result:"ok" in result?result.ok:undefined,verification,retryAutomatically:false});
  }
  return {propose,manage};
}
