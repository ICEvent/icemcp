import {statusTool} from "./authorizationStatus.js";
import {componentArguments,componentWrites} from "./componentWrites.js";
import {financeArguments,financePermission,financeTools} from "./financeWrites.js";
import {receiptArguments,receiptPermission,receiptTool} from "./receipt.js";
import {taskTools as fullTaskTools,taskArguments,deadlineTool,parseDeadline,deadlineUpdate} from "./taskTools.js";
import {privateSubTodoTool,privateSubTodoArguments} from "./privateSubTodoTool.js";
import {privateTodoCommentTools,privateTodoCommentListTool,privateTodoCommentAppendTool,privateTodoCommentArguments} from "./privateTodoCommentTools.js";
import {assignedTodoProgressTool,assignedTodoChangeArguments} from "./assignedTodoWriteTool.js";
import {assignedTodoOperations} from "./assignedTodo.js";
import {operatorDailyReviewTool,reviewOperatorDailyPage} from "./operatorDailyReview.js";
import {followupReviewTool,reviewTourFollowupPage} from "./tourFollowupReview.js";
import {tourV2Operations} from "./tourV2Reads.js";
import {tourTransactionOperation} from "./tourTransactionPreflight.js";
import {tourChangeOperation} from "./tourChangePlan.js";
import {tourAuditOperation} from "./tourBusinessAudit.js";
import {tourContextOperation} from "./tourBusinessContext.js";
import {extraFinanceDefinitions} from "./financeReads.js";
import {componentTools} from "./componentTools.js";
import {eventArguments,eventDetailTool,eventWriteTools,isEventWriteTool} from './eventTools.js';
import { compareDraftTool, compareTourDraft } from "./tourDraftCompare.js";
import { recordAuditTool, auditRecords } from "./recordAudit.js";
import { validateDraftTool, validateDraftRequest } from "./tourDraftTool.js";
import { calendarDiscoveryTool } from "./iceauthReader.js";
import { proposalTool } from "./tourWorkflow.js";
import { previewTool, privateTools, type privateReader } from "./private.js";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { createToolServer } from "./core/server.js";
import { toText } from "./core/serialize.js";
export { serialize, toText } from "./core/serialize.js";

import { listPublicEvents, getPublicEvent, getRegistrationStatus } from "./canisters/icevent.js";
import { createOneBlockActor } from "./canisters/oneblock.js";
import { createDefundsActor } from "./canisters/defunds.js";

const remoteOnlyReads = new Set([...assignedTodoOperations.map(op=>"icevent_private_"+op),...tourV2Operations.map(op=>"icevent_private_"+op),...extraFinanceDefinitions.map(t=>"icevent_private_"+t[0]),"icevent_private_"+tourContextOperation,"icevent_private_"+tourAuditOperation,"icevent_private_"+tourChangeOperation,"icevent_private_"+tourTransactionOperation]);
const publicTools = new Set(["icevent_list_public_events", "icevent_get_public_event", "icevent_get_registration_status"]);

export function createMcpServer(publicOnly = false, reader?: ReturnType<typeof privateReader>): Server {
  publicOnly = publicOnly || process.env.MCP_PUBLIC_ONLY === "true" || process.env.VERCEL_PROJECT_NAME === "icemcp-public";
  const remoteReadOnly = !!reader && "remoteReadOnly" in reader && reader.remoteReadOnly === true;
  // Capability comes only from the verified server-side OAuth adapter.
  const assignedTodoWriter=remoteReadOnly&&reader&&"remoteAssigneeTodoWrite" in reader&&reader.remoteAssigneeTodoWrite===true&&"assigneeTodoWrite" in reader&&typeof reader.assigneeTodoWrite==="function"?reader.assigneeTodoWrite:undefined;
  const todoWriteCalendar=remoteReadOnly&&reader&&"remoteTodoWriteCalendar" in reader&&typeof reader.remoteTodoWriteCalendar==="string"?reader.remoteTodoWriteCalendar:undefined;
  const todoWriteChallenge=remoteReadOnly&&reader&&"remoteTodoWriteChallenge" in reader&&typeof reader.remoteTodoWriteChallenge==="string"?reader.remoteTodoWriteChallenge:undefined;
  const discoverTodoWrite=!!assignedTodoWriter||!!(todoWriteCalendar&&todoWriteChallenge);
  const commentReader=remoteReadOnly&&reader&&"privateTodoComment" in reader&&typeof reader.privateTodoComment==="function"?reader.privateTodoComment:undefined;
  const commentCalendar=remoteReadOnly&&reader&&"remoteCommentCalendar" in reader&&typeof reader.remoteCommentCalendar==="string"?reader.remoteCommentCalendar:undefined;
  const commentWrite=remoteReadOnly&&reader&&"remoteCommentWrite" in reader&&reader.remoteCommentWrite===true;
  const commentChallenge=remoteReadOnly&&reader&&"remoteCommentWriteChallenge" in reader&&typeof reader.remoteCommentWriteChallenge==="string"?reader.remoteCommentWriteChallenge:undefined;
  const availableCommentTools=commentReader&&commentCalendar?[privateTodoCommentListTool,...(commentWrite||commentChallenge?[privateTodoCommentAppendTool]:[])]:[];
  const taskWriter=remoteReadOnly&&reader&&"privateTask" in reader&&typeof reader.privateTask==="function"?reader.privateTask:undefined;
  const taskCalendar=remoteReadOnly&&reader&&"remoteTaskCalendar" in reader&&typeof reader.remoteTaskCalendar==="string"?reader.remoteTaskCalendar:undefined;
  const taskWrite=remoteReadOnly&&reader&&"remoteTaskWrite" in reader&&reader.remoteTaskWrite===true;
  const taskChallenge=remoteReadOnly&&reader&&"remoteTaskChallenge" in reader&&typeof reader.remoteTaskChallenge==="string"?reader.remoteTaskChallenge:undefined;
  const businessPermissions=remoteReadOnly&&reader&&"businessPermissions" in reader&&Array.isArray(reader.businessPermissions)?reader.businessPermissions:[];
  const withConsent=<T extends {description:string}>(tool:T)=>({...tool,
    description:tool.description+" Requires separate ICEvent business consent and live calendar permissions.",
    _meta:{securitySchemes:[{type:"oauth2",scopes:["icevent.read"]}]}
  });
  const writableComponents=taskWriter&&taskCalendar?componentWrites.filter(x=>businessPermissions.includes(x.permission)).map(x=>withConsent(x.tool)):[];
  const managedFinance=businessPermissions.includes(financePermission);
  const receiptTools=taskWriter&&taskCalendar&&managedFinance?[withConsent(receiptTool),...financeTools.map(withConsent)]:
   taskWriter&&taskCalendar&&businessPermissions.includes(receiptPermission)?[withConsent(receiptTool)]:[];
  const commentTools=businessPermissions.includes("icevent.todo.comment.write")?availableCommentTools.map(withConsent):availableCommentTools;
  const managedChild=businessPermissions.includes("icevent.todo.manage")?withConsent(privateSubTodoTool):
   {...privateSubTodoTool,_meta:{securitySchemes:[{type:"oauth2",scopes:["icevent.read","icevent.todo.manage"]}]}};
  const discoverTask=!!(taskWriter&&taskCalendar&&(taskWrite||taskChallenge));
  const subTodoWriter=remoteReadOnly&&reader&&"privateSubTodo" in reader&&typeof reader.privateSubTodo==="function"?reader.privateSubTodo:undefined;
  const subTodoCalendar=remoteReadOnly&&reader&&"remoteSubTodoCalendar" in reader&&typeof reader.remoteSubTodoCalendar==="string"?reader.remoteSubTodoCalendar:undefined;
  const subTodoWrite=remoteReadOnly&&reader&&"remoteSubTodoWrite" in reader&&reader.remoteSubTodoWrite===true;
  const subTodoChallenge=remoteReadOnly&&reader&&"remoteSubTodoChallenge" in reader&&typeof reader.remoteSubTodoChallenge==="string"?reader.remoteSubTodoChallenge:undefined;
  const discoverSubTodo=!!(subTodoWriter&&subTodoCalendar&&(subTodoWrite||subTodoChallenge));


  const remoteEventWrite=remoteReadOnly&&!!reader&&"remoteEventWrite" in reader&&reader.remoteEventWrite===true;
  const eventWriteCalendar=remoteReadOnly&&reader&&"remoteEventWriteCalendar" in reader&&typeof reader.remoteEventWriteCalendar==="string"?reader.remoteEventWriteCalendar:undefined;
  const eventWriteChallenge=remoteReadOnly&&reader&&"remoteEventWriteChallenge" in reader&&typeof reader.remoteEventWriteChallenge==="string"?reader.remoteEventWriteChallenge:undefined;
  const discoverEventWrite=remoteEventWrite||!!(eventWriteCalendar&&eventWriteChallenge);
  const compatibilityTools=componentTools.filter(t=>!privateTools.some(p=>p.name===t.name));
  const statusReader=remoteReadOnly&&reader&&"authorizationStatus" in reader&&typeof reader.authorizationStatus==="function"?reader.authorizationStatus:undefined;
  const taskTools=[...fullTaskTools,deadlineTool];
  const remoteTools = new Set([...writableComponents.map(t=>t.name),...receiptTools.map(t=>t.name),...(statusReader?[statusTool.name]:[]),...compatibilityTools.map(t=>t.name),...availableCommentTools.map(t=>t.name),...(discoverTask?taskTools.map(t=>t.name):[]),...(discoverSubTodo?[privateSubTodoTool.name]:[]),...(discoverTodoWrite?[assignedTodoProgressTool.name]:[]),...privateTools.map(t=>t.name),calendarDiscoveryTool.name,followupReviewTool.name,operatorDailyReviewTool.name,validateDraftTool.name,recordAuditTool.name,compareDraftTool.name,eventDetailTool.name,...(discoverEventWrite?eventWriteTools.map(t=>t.name):[])]);
  return createToolServer({ name: "icemcp", version: "1.0.0" }, async () => ({
    tools: [
      ...(remoteReadOnly && !publicOnly ? [...writableComponents,...receiptTools,...(statusReader?[statusTool]:[]),...compatibilityTools,...commentTools,...(discoverTask?(businessPermissions.includes("icevent.todo.manage")?taskTools.map(withConsent):taskTools):[]),...(discoverSubTodo?[taskWrite?managedChild:privateSubTodoTool]:[]),...(discoverTodoWrite?[assignedTodoProgressTool]:[]),calendarDiscoveryTool,followupReviewTool,operatorDailyReviewTool,recordAuditTool,compareDraftTool,eventDetailTool,...(discoverEventWrite?(businessPermissions.includes("icevent.event.write")?eventWriteTools.map(withConsent):eventWriteTools):[])] : []),
      ...(reader && !publicOnly ? [...privateTools, validateDraftTool, previewTool, ...("propose" in reader ? [proposalTool] : [])] : []),
      {
        name: "icevent_list_public_events",
        description: "Search publicly readable ICEvent events by UTC date range and optional keyword. Read-only. Includes kind and optional activity price and attendeeLimit. Limits are total capacity. Use icevent_get_registration_status for activity availability.",
        inputSchema: {
          type: "object",
          properties: {
            startDate: { type: "string", description: "Start date YYYY-MM-DD UTC" },
            endDate: { type: "string", description: "End boundary YYYY-MM-DD UTC" },
            keyword: { type: "string", maxLength: 200 },
            page: { type: "integer", minimum: 0, maximum: 100, default: 0 },
          },
          required: ["startDate", "endDate"],
          additionalProperties: false,
        },
      },
      {
        name: "icevent_get_public_event",
        description: "Read public event details by ID. Returns null for missing or non-public events. Read-only. Includes kind and optional activity price and attendeeLimit. Limits are total capacity. Use icevent_get_registration_status for activity availability.",
        inputSchema: {
          type: "object",
          properties: { id: { type: "string", pattern: "^[1-9][0-9]{0,29}$" } },
          required: ["id"],
          additionalProperties: false,
        },
      },
      {
        name: "icevent_get_registration_status",
        description: "Check a public activity ID for registration capacity. acceptingRequests means space for new signed-in applicants, subject to approval. Pending requests count. full means zero seats. inactive means ended, finished or canceled. For unknown, report availability unconfirmed. Read-only.",
        inputSchema: {
          type: "object",
          properties: { id: { type: "string", pattern: "^[1-9][0-9]{0,29}$" } },
          required: ["id"],
          additionalProperties: false,
        },
      },
      // ── OneBlock ────────────────────────────────────────────────────────
      {
        name: "oneblock_get_profile",
        description:
          "Get a OneBlock life-path profile by its unique ID string.",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string", description: "The profile ID (e.g. alice)" },
          },
          required: ["id"],
        },
      },
      {
        name: "oneblock_get_profile_by_principal",
        description:
          "Look up a OneBlock profile by the owner's Internet Computer principal.",
        inputSchema: {
          type: "object",
          properties: {
            principal: {
              type: "string",
              description: "The IC principal text (e.g. xxxxx-xxxxx-…-cai)",
            },
          },
          required: ["principal"],
        },
      },
      {
        name: "oneblock_search_profiles",
        description: "Search OneBlock profiles by display name.",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "Name search string" },
          },
          required: ["query"],
        },
      },
      {
        name: "oneblock_list_profiles",
        description: "List OneBlock profiles with pagination.",
        inputSchema: {
          type: "object",
          properties: {
            page_size: {
              type: "number",
              description: "Number of profiles per page (default 10)",
            },
            page_number: {
              type: "number",
              description: "Page number starting at 1 (default 1)",
            },
          },
        },
      },
      {
        name: "oneblock_get_profile_count",
        description: "Return the total number of registered OneBlock profiles.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "oneblock_get_default_profiles",
        description: "Return featured / default showcase profiles.",
        inputSchema: {
          type: "object",
          properties: {
            size: {
              type: "number",
              description: "How many profiles to return (default 10)",
            },
          },
        },
      },
      // ── Defunds ─────────────────────────────────────────────────────────
      {
        name: "defunds_get_all_grants",
        description:
          "Return all grant proposals from the Defunds charity platform.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "defunds_get_grant",
        description: "Return a single Defunds grant by numeric ID.",
        inputSchema: {
          type: "object",
          properties: {
            grant_id: {
              type: "number",
              description: "Numeric grant identifier",
            },
          },
          required: ["grant_id"],
        },
      },
      {
        name: "defunds_get_grant_voting_status",
        description:
          "Return the current voting status for a specific Defunds grant.",
        inputSchema: {
          type: "object",
          properties: {
            grant_id: { type: "number", description: "Grant ID" },
          },
          required: ["grant_id"],
        },
      },
      {
        name: "defunds_get_grant_comments",
        description: "Return community comments for a Defunds grant.",
        inputSchema: {
          type: "object",
          properties: {
            grant_id: { type: "number", description: "Grant ID" },
          },
          required: ["grant_id"],
        },
      },
      {
        name: "defunds_get_total_donations",
        description:
          "Return the total accumulated donations (in e8s) on Defunds.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "defunds_get_total_voting_power",
        description: "Return the total accumulated voting power on Defunds.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "defunds_get_public_groups",
        description:
          "Return all public community group funds on the Defunds platform.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "defunds_get_group",
        description: "Return a single Defunds community group by numeric ID.",
        inputSchema: {
          type: "object",
          properties: {
            group_id: { type: "number", description: "Group ID" },
          },
          required: ["group_id"],
        },
      },
      {
        name: "defunds_get_group_proposals",
        description: "Return all proposals for a specific Defunds group.",
        inputSchema: {
          type: "object",
          properties: {
            group_id: { type: "number", description: "Group ID" },
          },
          required: ["group_id"],
        },
      },
      {
        name: "defunds_get_all_proposals",
        description: "Return all group proposals across all Defunds groups.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "defunds_get_public_ai_agent_funds",
        description:
          "Return public AI-agent managed funds on the Defunds platform.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "defunds_get_voting_policy",
        description:
          "Return the global Defunds voting policy (minVotePercentage, minPowerPercentage, maxAmountPercentage).",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "defunds_get_exchange_rates",
        description:
          "Return current exchange rates used by the Defunds donation system.",
        inputSchema: { type: "object", properties: {} },
      },
    ].filter(tool => (!publicOnly || publicTools.has(tool.name)) && (!remoteReadOnly || remoteTools.has(tool.name)) && (remoteReadOnly || !remoteOnlyReads.has(tool.name))),
  }), async (request) => {
    const { name, arguments: args } = request.params;
    if ((!remoteReadOnly && remoteOnlyReads.has(name)) || (!remoteReadOnly && compatibilityTools.some(t=>t.name===name)) || (publicOnly && !publicTools.has(name)) || (remoteReadOnly && !remoteTools.has(name)) || (!remoteReadOnly && name===calendarDiscoveryTool.name)) {
      return { content: [{ type: "text", text: "Tool not available" }], isError: true };
    }
    const a = (args ?? {}) as Record<string, unknown>;
    if(name===statusTool.name){
      if(!publicOnly&&statusReader){
       try{return {content:[{type:"text",text:toText(await statusReader(a))}]};}catch{}
      }
      return {content:[{type:"text",text:"Authorization status unavailable. Check the selected calendar and connection. No permission inferred."}],isError:true};
    }
    if (name === eventDetailTool.name || isEventWriteTool(name)) {
      if (!reader || !remoteReadOnly || publicOnly) return {content:[{type:"text",text:"Tool not available"}],isError:true};
      if (isEventWriteTool(name)) {
        // Discovery is not authorization. No read-only token reaches ICEAuth mutation.
        try { eventArguments(name,a); } catch { return {content:[{type:"text",text:"Invalid Event request."}],isError:true}; }
        if (eventWriteCalendar!==undefined&&eventWriteCalendar!=="selected"&&a.calendar!==eventWriteCalendar) return {content:[{type:"text",text:"Event write is not available for this calendar."}],isError:true};
        if (!remoteEventWrite) {
          if(eventWriteChallenge&&eventWriteCalendar) return {content:[{type:"text",text:"Event write requires additional OAuth consent in the designated calendar. No event was saved."}],isError:true,_meta:{"mcp/www_authenticate":[eventWriteChallenge]}};
          return {content:[{type:"text",text:"Tool not available"}],isError:true};
        }
      }
      try { return {content:[{type:"text",text:toText(await reader(name,a))}]}; }
      catch { return {content:[{type:"text",text:isEventWriteTool(name)?"Event write unavailable or outcome uncertain. Read the current calendar or event before considering another request; never retry automatically.":"Event unavailable. Check arguments, access and service availability."}],isError:true}; }
    }
    if(componentWrites.some(x=>x.tool.name===name)){
      if(publicOnly||!writableComponents.some(t=>t.name===name)||!taskWriter)return {content:[{type:"text",text:"Tool not available"}],isError:true};
      let command;
      try{command=componentArguments(name,a)}catch{return {content:[{type:"text",text:"Check fields and expected values."}],isError:true}}
      try{return {content:[{type:"text",text:toText(await taskWriter(name,command))}]};}
      catch{return {content:[{type:"text",text:"Write unavailable or uncertain. Check the calendar before retrying."}],isError:true};}
    }
    if(name===receiptTool.name||financeTools.some(t=>t.name===name)){
      if(publicOnly||!receiptTools.some(t=>t.name===name)||!taskWriter)return {content:[{type:"text",text:"Tool not available"}],isError:true};
      let command;
      try{command=name===receiptTool.name?receiptArguments(a):financeArguments(name,a)}catch{return {content:[{type:"text",text:"Check financial fields, date and totals in cents."}],isError:true}}
      try{return {content:[{type:"text",text:toText(await taskWriter(name,command))}]};}
      catch{return {content:[{type:"text",text:"Financial result unavailable or unconfirmed. Check finance_operation_status with the original requestId and verify the ledger. Never retry automatically."}],isError:true};}
    }
    if(taskTools.some(t=>t.name===name)){
      if(publicOnly||!remoteReadOnly||!discoverTask||!taskWriter)return {content:[{type:"text",text:"Tool not available"}],isError:true};
      let command;
      const deadline=name===deadlineTool.name;
      try{command=deadline?parseDeadline(a):taskArguments(name,a)}
      catch{
        const revisionRequired=(deadline||name==="icevent_private_update_todo") &&
          (typeof a.expectedRevision!=="string"||!/^[a-f0-9]{64}$/.test(a.expectedRevision));
        return {content:[{type:"text",text:revisionRequired?
          "No write. Pass revision from get_todo as expectedRevision. Refresh the MCP tool list if this field is missing.":
          "Invalid private task request."}],isError:true};
      }
      if(taskCalendar!=="selected"&&command.calendar!==taskCalendar)return {content:[{type:"text",text:"Task management unavailable for this Calendar."}],isError:true};
      if(!taskWrite)return {content:[{type:"text",text:"Task management requires separate OAuth consent. No task was created."}],isError:true,_meta:{"mcp/www_authenticate":[taskChallenge!]}};
      if(deadline){
        try{
          const input=parseDeadline(command);
          const row=await reader!("icevent_private_get_todo",{calendar:input.calendar,id:input.id});
          if(row && typeof row==="object" && "isTaskOwner" in row && row.isTaskOwner===false){
            return {isError:true,content:[{type:"text",text:"TASK_OWNER_REQUIRED: No write. Connect as the task owner. Calendar administrator access alone cannot change this deadline."}]};
          }
          command=deadlineUpdate(input,row);
        }catch{
          return {content:[{type:"text",text:"No write. Re-read get_todo and check task eligibility and revision."}],isError:true};
        }
      }
      try{return {content:[{type:"text",text:toText(await taskWriter(deadline?"icevent_private_update_todo":name,command))}]};}
      catch{return {content:[{type:"text",text:"Task management unavailable or uncertain. Check calendar_todos and get_todo; never retry automatically."}],isError:true};}
    }
    if(name===privateSubTodoTool.name){
      if(publicOnly||!remoteReadOnly||!discoverSubTodo||!subTodoWriter)return {content:[{type:"text",text:"Tool not available"}],isError:true};
      let command;
      try{command=privateSubTodoArguments(a)}catch{return {content:[{type:"text",text:"Invalid private subtask request."}],isError:true}}
      if(subTodoCalendar!=="selected"&&command.calendar!==subTodoCalendar)return {content:[{type:"text",text:"Subtask creation unavailable for this Calendar."}],isError:true};
      if(!subTodoWrite)return {content:[{type:"text",text:"Subtask creation requires separate OAuth consent. No task was created."}],isError:true,_meta:{"mcp/www_authenticate":[subTodoChallenge!]}};
      try{return {content:[{type:"text",text:toText(await subTodoWriter(command))}]};}
      catch{return {content:[{type:"text",text:"Subtask creation unavailable or uncertain. Read the parent children; never retry automatically."}],isError:true};}
    }
    if (privateTodoCommentTools.some(t=>t.name===name)) {
      if(publicOnly||!remoteReadOnly||!commentReader||!commentCalendar||!availableCommentTools.some(t=>t.name===name))return {content:[{type:"text",text:"Tool not available"}],isError:true};
      let command;
      try{command=privateTodoCommentArguments(name,a)}catch{return {content:[{type:"text",text:"Invalid private comment request."}],isError:true}}
      if(commentCalendar!=="selected"&&command.calendar!==commentCalendar)return {content:[{type:"text",text:"Private comment unavailable for this Calendar."}],isError:true};
      if(!commentWrite)return {content:[{type:"text",text:"Select Manage Comments to view or append private Todo comments. No comment was saved."}],isError:true,_meta:{"mcp/www_authenticate":[commentChallenge!]}};
      try{return {content:[{type:"text",text:toText(await commentReader(name,command))}]};}
      catch{return {content:[{type:"text",text:"Private comment unavailable or outcome uncertain. Never retry automatically; read the current comments."}],isError:true};}
    }
    if (name === assignedTodoProgressTool.name) {
      if (!discoverTodoWrite || publicOnly || !remoteReadOnly) return {content:[{type:"text",text:"Tool not available"}],isError:true};
      let command;
      try{command=assignedTodoChangeArguments(a)}catch{return {content:[{type:"text",text:"Invalid assigned Todo request."}],isError:true}}
      if(todoWriteCalendar&&command.calendar!==todoWriteCalendar)return {content:[{type:"text",text:"Todo write unavailable for this Calendar."}],isError:true};
      if(!assignedTodoWriter)return {content:[{type:"text",text:"Assigned Todo write requires separate consent. No task was changed."}],isError:true,_meta:{"mcp/www_authenticate":[todoWriteChallenge!]}};
      try{return {content:[{type:"text",text:toText(await assignedTodoWriter(command))}]};}
      catch{return {content:[{type:"text",text:"Assigned Todo update unavailable or unconfirmed. Do not retry automatically; read current Todo."}],isError:true};}
    }
    if (name === operatorDailyReviewTool.name) {
      if (!reader || !remoteReadOnly || publicOnly) return {content:[{type:"text",text:"Tool not available"}],isError:true};
      try {return {content:[{type:"text",text:toText(await reviewOperatorDailyPage(a,reader))}]};}
      catch {return {content:[{type:"text",text:"Operator review unavailable. Check arguments, calendar access and service availability."}],isError:true};}
    }
    if (name === followupReviewTool.name) {
      if (!reader || !remoteReadOnly || publicOnly) return {content:[{type:"text",text:"Tool not available"}],isError:true};
      try {return {content:[{type:"text",text:toText(await reviewTourFollowupPage(a,reader))}]};}
      catch {return {content:[{type:"text",text:"Follow-up review unavailable. Check calendar access and service availability."}],isError:true};}
    }
    if (name === compareDraftTool.name) {
      if (!reader || !remoteReadOnly || publicOnly) return {content:[{type:"text",text:"Tool not available"}],isError:true};
      try { return {content:[{type:"text",text:toText(await compareTourDraft(a,reader))}]}; }
      catch { return {content:[{type:"text",text:"Comparison unavailable. Check draft, target record, access and service availability. No comparison conclusion can be drawn."}],isError:true}; }
    }
    if (name === recordAuditTool.name) {
      if (!reader || !remoteReadOnly || publicOnly) return {content:[{type:"text",text:"Tool not available"}],isError:true};
      try { return {content:[{type:"text",text:toText(await auditRecords(a,reader))}]}; }
      catch { return {content:[{type:"text",text:"Audit unavailable. Check arguments, access and service availability. No audit conclusion can be drawn."}],isError:true}; }
    }
    if (reader && !publicOnly && name === validateDraftTool.name) {
      try {
        return { content: [{ type: "text", text: toText(validateDraftRequest(a)) }] };
      } catch {
        return { content: [{ type: "text", text: "Invalid draft request." }], isError: true };
      }
    }
    if (reader && !publicOnly && name.startsWith("icevent_private_")) {
      try {
        return { content: [{ type: "text", text: toText(name === proposalTool.name && "propose" in reader && typeof reader.propose === "function" ? await reader.propose(a) : await reader(name, a)) }] };
      } catch {
        return { content: [{ type: "text", text: "Private request failed. Check arguments, access and service availability." }], isError: true };
      }
    }

    try {
      switch (name) {
        case "icevent_get_registration_status": {
          return { content: [{ type: "text", text: toText(await getRegistrationStatus(a)) }] };
        }
        case "icevent_get_public_event": {
          const result = await getPublicEvent(a);
          return { content: [{ type: "text", text: toText(result) }] };
        }
        case "icevent_list_public_events": {
          const result = await listPublicEvents(a);
          return { content: [{ type: "text", text: toText(result) }] };
        }
        // ── OneBlock ──────────────────────────────────────────────────────
        case "oneblock_get_profile": {
          const actor = createOneBlockActor();
          const result = await (actor as any).getProfile(String(a.id));
          return { content: [{ type: "text", text: toText(result) }] };
        }

        case "oneblock_get_profile_by_principal": {
          const actor = createOneBlockActor();
          const result = await (actor as any).getProfileByPrincipal(
            String(a.principal)
          );
          return { content: [{ type: "text", text: toText(result) }] };
        }

        case "oneblock_search_profiles": {
          const actor = createOneBlockActor();
          const result = await (actor as any).searchProfilesByName(
            String(a.query)
          );
          return { content: [{ type: "text", text: toText(result) }] };
        }

        case "oneblock_list_profiles": {
          const actor = createOneBlockActor();
          const pageSize = BigInt(
            typeof a.page_size === "number" ? a.page_size : 10
          );
          const pageNum = BigInt(
            typeof a.page_number === "number" ? a.page_number : 1
          );
          const result = await (actor as any).getProfiles(pageSize, pageNum);
          return { content: [{ type: "text", text: toText(result) }] };
        }

        case "oneblock_get_profile_count": {
          const actor = createOneBlockActor();
          const result = await (actor as any).getProfileCount();
          return { content: [{ type: "text", text: toText(result) }] };
        }

        case "oneblock_get_default_profiles": {
          const actor = createOneBlockActor();
          const size = BigInt(typeof a.size === "number" ? a.size : 10);
          const result = await (actor as any).getDefaultProfiles(size);
          return { content: [{ type: "text", text: toText(result) }] };
        }

        // ── Defunds ───────────────────────────────────────────────────────
        case "defunds_get_all_grants": {
          const actor = createDefundsActor();
          const result = await (actor as any).getAllGrants();
          return { content: [{ type: "text", text: toText(result) }] };
        }

        case "defunds_get_grant": {
          const actor = createDefundsActor();
          const result = await (actor as any).getGrant(
            BigInt(Number(a.grant_id))
          );
          return { content: [{ type: "text", text: toText(result) }] };
        }

        case "defunds_get_grant_voting_status": {
          const actor = createDefundsActor();
          const result = await (actor as any).getGrantVotingStatus(
            BigInt(Number(a.grant_id))
          );
          return { content: [{ type: "text", text: toText(result) }] };
        }

        case "defunds_get_grant_comments": {
          const actor = createDefundsActor();
          const result = await (actor as any).getGrantComments(
            BigInt(Number(a.grant_id))
          );
          return { content: [{ type: "text", text: toText(result) }] };
        }

        case "defunds_get_total_donations": {
          const actor = createDefundsActor();
          const result = await (actor as any).getTotalDonations();
          return { content: [{ type: "text", text: toText(result) }] };
        }

        case "defunds_get_total_voting_power": {
          const actor = createDefundsActor();
          const result = await (actor as any).getTotalVotingPower();
          return { content: [{ type: "text", text: toText(result) }] };
        }

        case "defunds_get_public_groups": {
          const actor = createDefundsActor();
          const result = await (actor as any).getPublicGroups();
          return { content: [{ type: "text", text: toText(result) }] };
        }

        case "defunds_get_group": {
          const actor = createDefundsActor();
          const result = await (actor as any).getGroup(
            BigInt(Number(a.group_id))
          );
          return { content: [{ type: "text", text: toText(result) }] };
        }

        case "defunds_get_group_proposals": {
          const actor = createDefundsActor();
          const result = await (actor as any).getGroupProposals(
            BigInt(Number(a.group_id))
          );
          return { content: [{ type: "text", text: toText(result) }] };
        }

        case "defunds_get_all_proposals": {
          const actor = createDefundsActor();
          const result = await (actor as any).getAllProposals();
          return { content: [{ type: "text", text: toText(result) }] };
        }

        case "defunds_get_public_ai_agent_funds": {
          const actor = createDefundsActor();
          const result = await (actor as any).getPublicAIAgentFunds();
          return { content: [{ type: "text", text: toText(result) }] };
        }

        case "defunds_get_voting_policy": {
          const actor = createDefundsActor();
          const [minVote, minPower, maxAmount] = await (
            actor as any
          ).getVotingPolicy();
          return {
            content: [
              {
                type: "text",
                text: toText({
                  minVotePercentage: minVote,
                  minPowerPercentage: minPower,
                  maxAmountPercentage: maxAmount,
                }),
              },
            ],
          };
        }

        case "defunds_get_exchange_rates": {
          const actor = createDefundsActor();
          const result = await (actor as any).getExchangeRates();
          return { content: [{ type: "text", text: toText(result) }] };
        }

        default:
          return {
            content: [{ type: "text", text: `Unknown tool: ${name}` }],
            isError: true,
          };
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: "text", text: `Error: ${message}` }],
        isError: true,
      };
    }
  });

}
