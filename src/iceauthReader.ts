import {sendTask} from "./taskReceipt.js";
import {presentTodoRead} from "./assignedTodo.js";
import {componentArguments,componentWrites,assetPermission,schedulePermission,contactPermission,notePermission} from "./componentWrites.js";
import {financeArguments,financePermission,financeTools} from "./financeWrites.js";
import {receiptArguments,receiptPermission,receiptTool} from "./receipt.js";
import {taskArguments} from "./taskTools.js";
import {privateSubTodoArguments,privateSubTodoTool} from "./privateSubTodoTool.js";
import {privateTodoCommentArguments} from "./privateTodoCommentTools.js";
import {assignedTodoChangeArguments,assignedTodoProgressTool} from "./assignedTodoWriteTool.js";
import {validComponentArguments} from "./componentTools.js";
import {eventArguments,eventDetailTool,isEventWriteTool} from './eventTools.js';
import {validReadArguments} from "./readDispatcher.js";
import {approvalsOf} from "./businessAccess.js";
import {statusInput,statusResult} from "./authorizationStatus.js";
export const calendarDiscoveryTool = {
 name:"icevent_private_calendars",
 description:"List calendars explicitly authorized by the current grant. Read-only. Use returned nextCursor to continue, even if items is empty.",
 inputSchema:{type:"object" as const,additionalProperties:false,required:[] as string[],properties:{cursor:{type:"string",pattern:"^(0|[1-9][0-9]{0,2})$"}}}
};
export function iceauthReader({verifiedSubject,deadline,businessApproval,issuer,key,token,resources,allowEventWrite=false,eventWriteCalendar,eventWriteChallenge,allowTodoWrite=false,todoWriteCalendar,todoWriteChallenge,commentCalendar,allowCommentWrite=false,commentWriteChallenge,subTodoCalendar,allowSubTodoWrite=false,subTodoChallenge,taskCalendar,allowTaskWrite=false,taskChallenge,fetcher=fetch}:{verifiedSubject?:string;deadline?:number;businessApproval?:{permission:string;approvalId:string}|{permission:string;approvalId:string}[];issuer:string;key:string;token:string;resources:string[];allowEventWrite?:boolean;eventWriteCalendar?:string;eventWriteChallenge?:string;allowTodoWrite?:boolean;todoWriteCalendar?:string;todoWriteChallenge?:string;commentCalendar?:string;allowCommentWrite?:boolean;commentWriteChallenge?:string;subTodoCalendar?:string;allowSubTodoWrite?:boolean;subTodoChallenge?:string;taskCalendar?:string;allowTaskWrite?:boolean;taskChallenge?:string;fetcher?:typeof fetch}){
 const budget=()=>{
  const remaining=Math.min(45000,(deadline??(Date.now()+45000))-Date.now());
  if(remaining<=0)throw Error("AUTH_UNAVAILABLE");
  return AbortSignal.timeout(remaining);
 };
 const url=new URL(issuer);
 if(url.protocol!=="https:"||url.origin!==issuer||!/^[A-Za-z0-9_-]{43}$/.test(key)||Buffer.from(key,"base64url").toString("base64url")!==key)throw Error("Unavailable");
 const authorizationStatus=async(args:unknown)=>{
  const {calendar}=statusInput.parse(args);
  if(calendar&&!resources.includes("calendar:"+calendar))throw Error("Unavailable");
  const response=await fetcher(issuer+"/internal/read",{method:"POST",redirect:"error",cache:"no-store",
   signal:budget(),headers:{authorization:"Bearer "+token,"x-iceauth-service-key":key,
    "x-iceauth-check-access":"1",...(calendar?{"x-iceauth-calendar":calendar}:{}),"content-type":"application/json"},body:"{}"});
  if(!response.ok)throw Error("Unavailable");
  const data=await response.json() as {status:unknown};
  const status=statusResult.parse(data.status);
  if(status.calendarIds.some(id=>!resources.includes("calendar:"+id))||
     (calendar&&status.calendar?.id!==calendar)||(status.calendar&&!status.calendarIds.includes(status.calendar.id)))throw Error("Unavailable");
  if(!status.calendar)return status;
  const id=status.calendar.id;
  const todoEnabled=allowTaskWrite&&(taskCalendar==="selected"||taskCalendar===id);
  const eventEnabled=allowEventWrite&&(eventWriteCalendar==="selected"||eventWriteCalendar===id);
  const comments=allowCommentWrite&&(commentCalendar==="selected"||commentCalendar===id);
  const managedFinance=approvals.some(a=>a.permission===financePermission);
  const inCalendar=taskCalendar==="selected"||taskCalendar===id;
  return {...status,canManageAssets:inCalendar&&approvals.some(a=>a.permission===assetPermission)&&status.calendar.assetManagement==="allowed",
   canManageSchedules:inCalendar&&approvals.some(a=>a.permission===schedulePermission)&&status.calendar.scheduleManagement==="allowed",
   canManageNotes:inCalendar&&approvals.some(a=>a.permission===notePermission)&&status.calendar.noteManagement==="allowed",
   canManageContacts:inCalendar&&approvals.some(a=>a.permission===contactPermission)&&status.calendar.contactManagement==="allowed",
   canManageFinance:managedFinance&&(taskCalendar==="selected"||taskCalendar===id)&&status.calendar.financeManagement==="allowed",
   canCreateExpense:(managedFinance||approvals.some(a=>a.permission===receiptPermission))&&
   (taskCalendar==="selected"||taskCalendar===id)&&status.calendar.expenseCreation==="allowed",
   canManageComments:comments&&status.calendar.commentManagement==="allowed",
   canUpdateAssignedStatus:(allowTodoWrite&&todoWriteCalendar===id&&status.calendar.assignedProgress==="allowed")||todoEnabled&&status.calendar.taskVersion===3&&status.calendar.todoManagement==="allowed",
   canCreateSubtask:(allowSubTodoWrite&&subTodoCalendar===id&&status.calendar.subtaskCreation==="allowed")||todoEnabled&&[2,3].includes(status.calendar.taskVersion??1)&&status.calendar.todoManagement==="allowed",
   canManageTodos:todoEnabled&&status.calendar.todoManagement==="allowed",
   canManageEvents:eventEnabled&&status.calendar.eventManagement==="allowed",
   mcpTodoWriteEnabled:todoEnabled,mcpEventWriteEnabled:eventEnabled};
 };
 const approvals=approvalsOf(businessApproval);
 const proof=(permission:string):Record<string,string>=>{
  const match=approvals.find(a=>a.permission===permission);
  return match?{"x-iceauth-business-approval":match.approvalId}:{};
 };
 const read=async(name:string,args:Record<string,unknown>,signal?:AbortSignal)=>{
  const discovery=name===calendarDiscoveryTool.name;
  const eventDetail=name===eventDetailTool.name, eventWrite=isEventWriteTool(name);
  if(eventWrite&&(!allowEventWrite||(eventWriteCalendar!==undefined&&eventWriteCalendar!=="selected"&&args?.calendar!==eventWriteCalendar)))throw Error("Unavailable");
  if(eventDetail||eventWrite)eventArguments(name,args);
  if(!eventDetail&&!eventWrite&&(discovery?
    (!args||typeof args!=="object"||Array.isArray(args)||Object.entries(args).some(([k,v])=>k!=="cursor"||typeof v!=="string"||!/^(0|[1-9][0-9]{0,2})$/.test(v))):
    (!validReadArguments(name,args)&&!validComponentArguments(name,args))))throw Error("Unavailable");
  const {calendar,...input}=args;
  if(discovery? (input.cursor!==undefined&&!/^(0|[1-9][0-9]{0,2})$/.test(String(input.cursor))):!resources.includes("calendar:"+calendar))throw Error("Unavailable");
  let stage="fetch";
  const started=Date.now();
  try{
   const response=await fetcher(issuer+(eventWrite?"/internal/event-write":"/internal/read"),{method:"POST",redirect:"error",cache:"no-store",signal:signal?AbortSignal.any([signal,budget()]):budget(),headers:{...(eventWrite?proof("icevent.event.write"):{}),"content-type":"application/json",authorization:"Bearer "+token,"x-iceauth-service-key":key},body:JSON.stringify({calendar:discovery?null:calendar,operation:name.slice("icevent_private_".length),input})});
   if(!response.ok){stage="http_"+response.status;throw Error();}
   stage="response";
   const data=await response.json();
   if(!data||typeof data!=="object"||!Object.hasOwn(data,"result")||!("result" in data))throw Error();
   // Inform the operator before an owner-only edit. This flag grants no permissions.
   if(name==="icevent_private_get_todo" && verifiedSubject && typeof verifiedSubject==="string" &&
      data.result && typeof data.result==="object" && "calendar" in data.result && "id" in data.result && "owner" in data.result &&
      data.result.calendar===calendar && data.result.id===input.id &&
      typeof data.result.owner==="string" && data.result.owner){
    data.result={...data.result,isTaskOwner:data.result.owner===verifiedSubject};
   }
   return presentTodoRead(name,data.result) as Awaited<ReturnType<ReturnType<typeof import("./readDispatcher.js").readDispatcher>>>;
  }catch{if(process.env.ICEAUTH_READ_DIAGNOSTICS==="true")console.warn(JSON.stringify({component:"iceauth-reader",stage,elapsedMs:Date.now()-started}));throw Error("Unavailable")}
 };
 const assigneeTodoWrite=async(args:unknown)=>{
  const {calendar,...input}=assignedTodoChangeArguments(args);
  if(!allowTodoWrite||!todoWriteCalendar||calendar!==todoWriteCalendar||resources.length!==1||resources[0]!=="calendar:"+calendar)throw Error("Unavailable");
  const response=await fetcher(issuer+"/internal/todo-write",{method:"POST",redirect:"error",cache:"no-store",signal:budget(),headers:{"content-type":"application/json",authorization:"Bearer "+token,"x-iceauth-service-key":key},body:JSON.stringify({calendar,operation:assignedTodoProgressTool.name.slice("icevent_private_".length),input})});
  if(!response.ok)throw Error("Unavailable");
  const data=await response.json();
  if(!data||typeof data!=="object"||!Object.hasOwn(data,"result")||!("result" in data))throw Error("Unavailable");
  return data.result;
 };
 const privateTodoComment=async(name:string,args:unknown)=>{
  const {calendar,...input}=privateTodoCommentArguments(name,args);
  if(!allowCommentWrite||!commentCalendar||(commentCalendar!=="selected"&&(calendar!==commentCalendar||resources.length!==1))||!resources.includes("calendar:"+calendar))throw Error("Unavailable");
  const response=await fetcher(issuer+"/internal/todo-comment",{method:"POST",redirect:"error",cache:"no-store",signal:budget(),headers:{...proof("icevent.todo.comment.write"),"content-type":"application/json",authorization:"Bearer "+token,"x-iceauth-service-key":key},body:JSON.stringify({calendar,operation:name.slice("icevent_private_".length),input})});
  if(!response.ok)throw Error("Unavailable");
  const data=await response.json();
  if(!data||typeof data!=="object"||!Object.hasOwn(data,"result")||!("result" in data))throw Error("Unavailable");
  return data.result;
 };
 const privateTask=async(name:string,args:unknown)=>{
  const receipt=name===receiptTool.name;
  const component=componentWrites.find(x=>x.tool.name===name)?.permission;
  const financial=financeTools.some(t=>t.name===name);
  const managed=financial||(receipt&&approvals.some(a=>a.permission===financePermission));
  const operation=receipt&&managed?"create_finance_receipt":name.slice("icevent_private_".length);
  const {calendar,...input}=component?componentArguments(name,args):receipt?receiptArguments(args):financial?financeArguments(name,args):taskArguments(name,args);
  const allowed=component?approvals.some(a=>a.permission===component):managed?approvals.some(a=>a.permission===financePermission):receipt?approvals.some(a=>a.permission===receiptPermission):allowTaskWrite;
  if(!allowed||!taskCalendar||(taskCalendar!=="selected"&&(calendar!==taskCalendar||resources.length!==1))||!resources.includes("calendar:"+calendar))throw Error("Unavailable");
  const todo=!component && !financial && !receipt;
  const end=deadline??Date.now()+55000;
  const command:Record<string,unknown>={calendar,...input};
  const edit=todo && operation==="update_todo";
  const verify=todo && (edit || operation==="change_todo_status") && typeof command.id==="string"
   ? ()=>read("icevent_private_get_todo",{calendar,id:command.id},edit?AbortSignal.timeout(Math.max(1,end-Date.now()-300)):undefined) : undefined;
  // Leave time for one bounded read after a lost acknowledgement.
  const remaining=end-Date.now();
  const reserve=edit?Math.min(15000,Math.floor(remaining/3)):0;
  if(remaining<=0)throw Error("AUTH_UNAVAILABLE");
  const signal=edit?AbortSignal.timeout(remaining-reserve):todo&&!verify?AbortSignal.timeout(remaining):budget();
  return sendTask(()=>fetcher(issuer+"/internal/task-write",{
   method:"POST",redirect:"error",cache:"no-store",signal,
   headers:{...proof(component??(managed?financePermission:receipt?receiptPermission:"icevent.todo.manage")),"content-type":"application/json",authorization:"Bearer "+token,"x-iceauth-service-key":key},
   body:JSON.stringify({calendar,operation,input})
  }),verify,command,end);
 };
 const privateSubTodo=async(args:unknown)=>{
  const {calendar,...input}=privateSubTodoArguments(args);
  const managed=allowTaskWrite&&taskCalendar&&(taskCalendar==="selected"||(taskCalendar===calendar&&resources.length===1));
  if(!resources.includes("calendar:"+calendar)||(!managed&&(!allowSubTodoWrite||!subTodoCalendar||calendar!==subTodoCalendar||resources.length!==1)))throw Error("Unavailable");
  const response=await fetcher(issuer+(managed?"/internal/task-write":"/internal/subtodo-write"),{method:"POST",redirect:"error",cache:"no-store",signal:budget(),headers:{...(managed?proof("icevent.todo.manage"):{}),"content-type":"application/json",authorization:"Bearer "+token,"x-iceauth-service-key":key},body:JSON.stringify({calendar,operation:privateSubTodoTool.name.slice("icevent_private_".length),input})});
  if(!response.ok)throw Error("Unavailable");
  const data=await response.json();
  if(!data||typeof data!=="object"||!Object.hasOwn(data,"result")||!("result" in data))throw Error("Unavailable");
  return data.result;
 };
 return Object.assign(read,{authorizationStatus,businessPermissions:approvals.map(a=>a.permission),remoteReadOnly:true as const,remoteEventWrite:allowEventWrite,remoteEventWriteCalendar:eventWriteCalendar,remoteEventWriteChallenge:eventWriteChallenge,remoteAssigneeTodoWrite:allowTodoWrite,assigneeTodoWrite,remoteTodoWriteCalendar:todoWriteCalendar,remoteTodoWriteChallenge:todoWriteChallenge,remoteCommentCalendar:commentCalendar,remoteCommentWrite:allowCommentWrite,remoteCommentWriteChallenge:commentWriteChallenge,privateTodoComment,remoteSubTodoCalendar:allowTaskWrite?taskCalendar:subTodoCalendar,remoteSubTodoWrite:allowTaskWrite||allowSubTodoWrite,remoteSubTodoChallenge:subTodoChallenge,privateSubTodo,remoteTaskCalendar:taskCalendar,remoteTaskWrite:allowTaskWrite,remoteTaskChallenge:taskChallenge,privateTask});
}
