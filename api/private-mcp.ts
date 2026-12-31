import {canLookupGrokConsent} from "../src/grokConsent.js";
import {canLookupGeminiConsent} from "../src/geminiConsent.js";
import {lookupBusiness,approvalsOf} from "../src/businessAccess.js";
import { iceauthReader } from "../src/iceauthReader.js";
import { signedWorkflow } from "../src/tourWorkflow.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import { verifyBearer } from "../src/core/oauth.js";
import { createLocalJWKSet } from "jose";
import { Ed25519KeyIdentity } from "@icp-sdk/core/identity";
import { signedReader } from "../src/private.js";
import { handleMcp } from "./mcp.js";

import { binding } from "../src/binding.js";

const scope = "icevent.read";
// Direct OAuth write scopes stay disabled for third-party clients.
export const isReadOnlyClient=(id:unknown)=>typeof id==="string"&&(/^icevent-(gemini|grok)(?:-|$)/.test(id)||id.startsWith("ice-dcr.")||(process.env.ICEVENT_MCP_READ_ONLY_CLIENT_IDS??"").split(",").includes(id));
const metadataPath = "/.well-known/oauth-protected-resource/mcp/private";

function config() {
  const { ICEVENT_MCP_ORIGIN: origin, ICEVENT_OAUTH_ISSUER: issuer,
    ICEVENT_OAUTH_JWKS: keys, ICEVENT_OAUTH_BINDINGS: bindings } = process.env;
  const dynamic = process.env.ICEVENT_BINDING_MODE === "ii";
  const remote = process.env.ICEVENT_BINDING_MODE === "iceauth";
  const serviceKey = process.env.ICEAUTH_READ_SERVICE_KEY;
  if (remote && (!serviceKey || !/^[A-Za-z0-9_-]{43}$/.test(serviceKey) || Buffer.from(serviceKey,"base64url").toString("base64url")!==serviceKey)) return;
  if (!origin || !issuer || !keys || (!dynamic && !remote && !bindings) || process.env.MCP_PUBLIC_ONLY === "true" ||
      process.env.VERCEL_PROJECT_NAME === "icemcp-public") return;
  const url = new URL(issuer);
  if (new URL(origin).origin !== origin || !origin.startsWith("https://") ||
      url.protocol !== "https:" || url.search || url.hash || url.username || url.password) return;
  return { origin, issuer, resource: origin + "/mcp/private",
    verify: createLocalJWKSet(JSON.parse(keys)), dynamic, remote, serviceKey, bindings: dynamic || remote ? [] : JSON.parse(bindings!) };
}

type Binding = { sub: string; calendars: string[]; identity: string };
export function privateHandler(factory = signedReader, metadata = false, manage = false) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    const deadline=Date.now()+55000;
    res.setHeader("Cache-Control", "private, no-store");
    const method=req.method??"";
    const origin=req.headers.origin;
    const report=(status:number)=>{if(process.env.ICEVENT_MCP_OAUTH_DIAGNOSTICS==="true")console.info(JSON.stringify({component:"mcp-oauth",route:metadata?"metadata":manage?"binding":"private",method:["GET","POST","HEAD","OPTIONS","DELETE"].includes(method)?method:"other",origin:origin?"present":"absent",status}));};
    const stop = (code: number) => { report(code); res.writeHead(code); res.end(); };
    let cfg;
    try { cfg = config(); } catch { return stop(503); }
    if (!cfg) return stop(404);
    const thirdParty=!!origin&&origin!==cfg.origin;
    // Only explicitly approved HTTPS browser origins can perform remote OAuth discovery.
    // Never allow cross-origin binding, cookies, or non-read-only authenticated clients.
    const approvedOrigins=(process.env.ICEVENT_MCP_ALLOWED_ORIGINS??"").split(",").filter(o=>{try{return new URL(o).origin===o&&o.startsWith("https://")}catch{return false}});
    if(thirdParty&&(!cfg.remote||manage||!approvedOrigins.includes(origin!)||req.headers.cookie))return stop(403);
    if(thirdParty){
      res.setHeader("Access-Control-Allow-Origin",origin!);
      res.setHeader("Vary","Origin");
      res.setHeader("Access-Control-Expose-Headers","WWW-Authenticate, MCP-Session-Id, MCP-Protocol-Version");
      if(method==="OPTIONS"){
        res.setHeader("Access-Control-Allow-Methods","GET, POST, HEAD, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers","Authorization, Content-Type, Accept, MCP-Protocol-Version, MCP-Session-Id, Last-Event-ID");
        return stop(204);
      }
    }
    const tours = cfg.dynamic && process.env.ICEVENT_TOUR_PROPOSALS === "true";
    const selectedCalendars=process.env.ICEVENT_CALENDAR_POLICY==="selected";
    const writeCalendar=selectedCalendars?"selected":process.env.ICEVENT_EVENT_WRITE_CALENDAR;
    const writeClient=process.env.ICEVENT_EVENT_WRITE_CLIENT_ID;
    const eventWrite=cfg.remote&&process.env.ICEVENT_EVENT_WRITE_ENABLED==="true"&&typeof writeCalendar==="string"&&(selectedCalendars||/^[1-9][0-9]{0,19}$/.test(writeCalendar))&&typeof writeClient==="string"&&!!writeClient.trim()&&!isReadOnlyClient(writeClient);
    const todoCalendar=process.env.ICEVENT_TODO_WRITE_CALENDAR;
    const todoClient=process.env.ICEVENT_TODO_WRITE_CLIENT_ID;
    const todoWrite=cfg.remote&&process.env.ICEVENT_TODO_WRITE_ENABLED==="true"&&typeof todoCalendar==="string"&&/^[1-9][0-9]{0,19}$/.test(todoCalendar)&&typeof todoClient==="string"&&!!todoClient.trim()&&todoClient.length<=256&&!isReadOnlyClient(todoClient);
    const commentCalendar=selectedCalendars?"selected":process.env.ICEVENT_TODO_COMMENT_CALENDAR;
    const commentClient=process.env.ICEVENT_TODO_COMMENT_CLIENT_ID;
    const commentEnabled=cfg.remote&&process.env.ICEVENT_TODO_COMMENT_ENABLED==="true"&&typeof commentCalendar==="string"&&(selectedCalendars||/^[1-9][0-9]{0,19}$/.test(commentCalendar))&&typeof commentClient==="string"&&!!commentClient.trim()&&commentClient.length<=256&&!isReadOnlyClient(commentClient);
    const taskCalendar=selectedCalendars?"selected":process.env.ICEVENT_TASK_WRITE_CALENDAR,taskClient=process.env.ICEVENT_TASK_WRITE_CLIENT_ID;
    const subTodoCalendar=process.env.ICEVENT_SUBTODO_WRITE_CALENDAR,subTodoClient=process.env.ICEVENT_SUBTODO_WRITE_CLIENT_ID;
    const taskEnabled=cfg.remote&&process.env.ICEVENT_TASK_WRITE_ENABLED==="true"&&typeof taskCalendar==="string"&&(selectedCalendars||/^[1-9][0-9]{0,19}$/.test(taskCalendar))&&typeof taskClient==="string"&&!!taskClient.trim()&&taskClient.length<=256&&!isReadOnlyClient(taskClient);
    const subTodoEnabled=cfg.remote&&process.env.ICEVENT_SUBTODO_WRITE_ENABLED==="true"&&typeof subTodoCalendar==="string"&&/^[1-9][0-9]{0,19}$/.test(subTodoCalendar)&&typeof subTodoClient==="string"&&!!subTodoClient.trim()&&subTodoClient.length<=256&&!isReadOnlyClient(subTodoClient);
    const client = process.env.ICEVENT_BINDING_CLIENT;
    if (manage && (!cfg.dynamic || !client)) return stop(404);
    if (manage && req.method === "GET") {
      const authorize = process.env.ICEVENT_AUTHORIZE_URL;
      const token = process.env.ICEVENT_TOKEN_URL;
      const derivationOrigin = process.env.ICEVENT_DERIVATION_ORIGIN;
      if (![authorize,token].every(u=>u?.startsWith("https://"))) return stop(503);
      res.setHeader("Content-Type","application/json");
      res.end(JSON.stringify({client,authorize,token,derivationOrigin,tours,resource:cfg.resource}));
      return;
    }
    if (manage && (req.method !== "POST" || req.headers.origin !== cfg.origin)) return stop(403);
    if (metadata) {
      if (req.method !== "GET" && req.method !== "HEAD") return stop(405);
      res.setHeader("Content-Type","application/json");
      report(200);
      res.end(req.method==="HEAD"?undefined:JSON.stringify({resource: cfg.resource, authorization_servers: [cfg.issuer],
        scopes_supported: [scope,...(cfg.remote?["offline_access"]:[]),...(thirdParty?[]:[...(eventWrite?["icevent.event.write"]:[]),...(todoWrite?["icevent.todo.assignee.write"]:[]),...(commentEnabled?["icevent.todo.comment.write"]:[]),...(subTodoEnabled?["icevent.todo.subtask.write"]:[]),...(taskEnabled?["icevent.todo.manage"]:[]),...(tours?["icevent.propose"]:[])])], bearer_methods_supported: ["header"]}));
      return;
    }
    // Offer alternatives on initial discovery only. ICEAuth issues at most one write scope.
    const initialScope = !thirdParty&&process.env.ICEVENT_MCP_READ_ONLY_CHALLENGE!=="true"&&taskEnabled
      ? [scope,"icevent.todo.manage",...(eventWrite && taskClient===writeClient ? ["icevent.event.write"] : [])].join(" ")
      : scope;
    const deny = (code: number) => {
      res.setHeader("WWW-Authenticate", 'Bearer resource_metadata="' + cfg.origin + metadataPath +
        '", scope="' + (manage ? 'icevent.bind' : code===401 && !req.headers.authorization ? initialScope : scope) + '"' + (code === 403 ? ', error="insufficient_scope"' : req.headers.authorization ? ', error="invalid_token"' : ''));
      stop(code);
    };
    const access = await verifyBearer(req.headers.authorization, cfg, manage ? "icevent.bind" : scope);
    if (access.status !== 200) return deny(access.status);
    const { token, payload } = access;
    if(thirdParty&&(!isReadOnlyClient(payload.client_id)||payload.scope!==scope))return stop(403);
    let reader;
    try {
      if (cfg.remote) {
        const resources = payload.resources;
        const permissions=String(payload.scope).split(" ");
        if(isReadOnlyClient(payload.client_id)&&payload.scope!==scope)return stop(403);
        const partner=canLookupGeminiConsent(payload,thirdParty)||canLookupGrokConsent(payload,origin);
        const eligible=eventWrite&&(payload.client_id===writeClient||partner)&&Array.isArray(resources)&&(selectedCalendars||resources.includes("calendar:"+writeCalendar));
        const directEventWrite=eligible&&(selectedCalendars||resources.length===1)&&permissions.length===2&&permissions.includes(scope)&&permissions.includes("icevent.event.write");
        const todoEligible=todoWrite&&payload.client_id===todoClient&&Array.isArray(resources)&&resources.includes("calendar:"+todoCalendar);
        const allowTodoWrite=todoEligible&&resources.length===1&&permissions.length===2&&permissions.includes(scope)&&permissions.includes("icevent.todo.assignee.write");
        const commentEligible=commentEnabled&&(payload.client_id===commentClient||partner)&&Array.isArray(resources)&&(selectedCalendars||(resources.length===1&&resources[0]==="calendar:"+commentCalendar));
        const directCommentWrite=commentEligible&&permissions.length===2&&permissions.includes(scope)&&permissions.includes("icevent.todo.comment.write");

        const taskEligible=taskEnabled&&(payload.client_id===taskClient||partner)&&Array.isArray(resources)&&(selectedCalendars||(resources.length===1&&resources[0]==="calendar:"+taskCalendar));
        const subTodoEligible=subTodoEnabled&&payload.client_id===subTodoClient&&Array.isArray(resources)&&resources.length===1&&resources[0]==="calendar:"+subTodoCalendar;
        const method=(req as IncomingMessage & {body?:{method?:string}}).body?.method;
        const approval=payload.scope===scope&&(eligible||taskEligible||commentEligible)&&(method==="tools/list"||method==="tools/call")
          ? await lookupBusiness(cfg.issuer,cfg.serviceKey!,token,fetch,true,deadline) : undefined;
        const allowCommentWrite=directCommentWrite||!!(commentEligible&&approvalsOf(approval).some(a=>a.permission==="icevent.todo.comment.write"));
        const discoverComment=commentEligible&&(payload.scope===scope||allowCommentWrite);
        const allowEventWrite=directEventWrite||!!(eligible&&approvalsOf(approval).some(a=>a.permission==="icevent.event.write"));
        const directTaskWrite=taskEligible&&permissions.length===2&&permissions.includes(scope)&&permissions.includes("icevent.todo.manage");
        const allowSubTodoWrite=subTodoEligible&&permissions.length===2&&permissions.includes(scope)&&permissions.includes("icevent.todo.subtask.write");
        const allowTaskWrite=directTaskWrite||!!(taskEligible&&approvalsOf(approval).some(a=>a.permission==="icevent.todo.manage"));
        const discoverTask=taskEligible&&(payload.scope===scope||allowTaskWrite);
        const discoverSubTodo=subTodoEligible&&(payload.scope===scope||allowSubTodoWrite);
        if (manage || (payload.scope !== scope&&!allowEventWrite&&!allowTodoWrite&&!allowCommentWrite&&!allowSubTodoWrite&&!allowTaskWrite) || typeof payload.grant_id !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(payload.grant_id) || !Array.isArray(resources) || !resources.length || resources.length>100 || !resources.every(r=>typeof r==="string" && /^calendar:[1-9][0-9]{0,19}$/.test(r))) return stop(403);
        const eventWriteChallenge=eligible?'Bearer resource_metadata="'+cfg.origin+metadataPath+'", scope="icevent.read icevent.event.write", error="insufficient_scope", error_description="Event write requires additional user consent"':undefined;
        const todoWriteChallenge=todoEligible?'Bearer resource_metadata="'+cfg.origin+metadataPath+'", scope="icevent.read icevent.todo.assignee.write", error="insufficient_scope", error_description="Assigned Todo write requires additional user consent"':undefined;
        const commentWriteChallenge=discoverComment?'Bearer resource_metadata="'+cfg.origin+metadataPath+'", scope="icevent.read icevent.todo.comment.write", error="insufficient_scope", error_description="Private Todo comment requires additional user consent"':undefined;
        const taskChallenge=discoverTask?'Bearer resource_metadata="'+cfg.origin+metadataPath+'", scope="icevent.read icevent.todo.manage", error="insufficient_scope", error_description="Private task management requires separate user consent"':undefined;
        const subTodoChallenge=discoverSubTodo?'Bearer resource_metadata="'+cfg.origin+metadataPath+'", scope="icevent.read icevent.todo.subtask.write", error="insufficient_scope", error_description="Sub-Todo creation requires separate user consent"':undefined;
        reader = iceauthReader({verifiedSubject:payload.sub,deadline,businessApproval:approval,issuer:cfg.issuer,key:cfg.serviceKey!,token,resources,allowEventWrite,eventWriteCalendar:eligible?writeCalendar:undefined,eventWriteChallenge,allowTodoWrite,todoWriteCalendar:todoEligible?todoCalendar:undefined,todoWriteChallenge,commentCalendar:discoverComment?commentCalendar:undefined,allowCommentWrite,commentWriteChallenge,subTodoCalendar:discoverSubTodo?subTodoCalendar:undefined,allowSubTodoWrite,subTodoChallenge,taskCalendar:discoverTask?taskCalendar:undefined,allowTaskWrite,taskChallenge});
      } else if (cfg.dynamic) {
        const subject = payload.sub;
        const resources = payload.resources;
        if (!Array.isArray(resources) || !resources.length ||
            !resources.every(r => typeof r === "string" && /^calendar:[1-9][0-9]{0,19}$/.test(r))) return stop(403);
        const allowed = (calendar:string) => resources.includes("calendar:"+calendar);
        const session = binding(cfg.issuer,cfg.resource,subject);
        const read = async () => {
          const active = await session.read();
          return active && allowed(active.calendar) && active.identity.getPrincipal().toText() === subject ? active : undefined;
        };
        if (manage) {
          if (payload.client_id !== client) return stop(403);
          const body = (req as IncomingMessage & {body?:{action:string;calendar:string;chain:string;op:string;id:string;digest:string}}).body;
          res.setHeader("Content-Type","application/json");
          switch (body?.action) {
            case "begin": if (!allowed(body.calendar)) return stop(403); return void res.end(JSON.stringify(await session.begin(body.calendar)));
            case "finish": return void res.end(JSON.stringify(await session.finish(body.chain, allowed)));
            case "revoke": return void res.end(JSON.stringify(await session.revoke()));
            case "tour": {
              if (!tours || !String(payload.scope).split(" ").includes("icevent.approve")) return stop(403);
              const active = await read();
              if (!active) return stop(403);
              const flow = signedWorkflow(active.calendar,active.identity);
              return void res.end(await flow.manage(body.op,body.id,body.digest));
            }
            case "status": {
              const active = await read();
              return void res.end(JSON.stringify({sub:payload.sub,calendar:active?.calendar,until:active?.until}));
            }
            default: return stop(400);
          }
        }
        const active = await read();
        if (!active) return stop(403);
        reader = factory([active.calendar],active.identity);
        if (tours && payload.scope.split(" ").includes("icevent.propose")) {
          const {propose} = signedWorkflow(active.calendar,active.identity);
          reader = Object.assign((name:string,args:Record<string,unknown>) =>
            factory([active.calendar],active.identity)(name,args), {propose});
        }
      } else {
        const matches: Binding[] = cfg.bindings.filter((b: Binding) => b.sub === payload.sub);
        if (matches.length !== 1) return stop(403);
        const {calendars, identity} = matches[0];
        if (!Array.isArray(calendars) || !calendars.length ||
            !calendars.every(c => typeof c === "string" && /^[1-9][0-9]{0,19}$/.test(c))) return stop(503);
        reader = factory(calendars, Ed25519KeyIdentity.fromJSON(identity));
      }
    } catch (error) {
      if(error instanceof Error&&error.message==="AUTH_UNAVAILABLE"&&!res.headersSent){
        res.writeHead(503,{"Content-Type":"application/json","Retry-After":"5"});
        res.end(JSON.stringify({error:"AUTH_UNAVAILABLE"}));
        return;
      }
      return stop(503);
    }
    if(process.env.ICEVENT_MCP_OAUTH_DIAGNOSTICS==="true"&&typeof res.once==="function"){
      const kind=isReadOnlyClient(payload.client_id)?"read_only":"other";
      res.once("finish",()=>console.info(JSON.stringify({component:"mcp-authenticated",method:method==="GET"?"GET":method==="POST"?"POST":"other",client:kind,status:res.statusCode})));
    }
    await handleMcp(req, res, false, reader);
  };
}

export default privateHandler();
