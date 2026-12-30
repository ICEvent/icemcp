// Read-only identity-bound projection. Caller is supplied only by ICEAuth,
// never from MCP arguments. Native Calendar ACL is enforced on each read.
import {createHash} from "node:crypto";
const nat=/^(0|[1-9][0-9]{0,19})$/,positive=/^[1-9][0-9]{0,19}$/;
function fail():never{throw Error("Assigned Todo unavailable")}
const statusNames=["new","progress","done"],types=["task","issue","idea","ticket","proposal","bounty"];
function tag(v:any,allowed:string[]){
 if(!v||typeof v!=="object"||Object.keys(v).length!==1||!allowed.includes(Object.keys(v)[0])||v[Object.keys(v)[0]]!==null)fail();
 return Object.keys(v)[0];
}
const hash=(data:unknown)=>createHash("sha256").update(JSON.stringify(data)).digest("hex");
type Actor=Record<string,(...args:any[])=>Promise<any>>;
export const assignedTodoOperations=["my_assigned_todos","my_assigned_todo"] as const;
export const assignedTodoDefinitions=[
 ["my_assigned_todos","Read only Todos assigned to the authenticated delegated identity in an authorized Calendar; status 0=new,1=progress,2=done. Optional zero-based native page; follow nextPage even when filtered items is empty. No assignee override.","status","page"],
 ["my_assigned_todo","Read one Todo assigned to the authenticated identity in the authorized Calendar, including revision for an explicit status change. Show displayDescription and ISO dates when available. No assignee override.","todoId",""]
];
function scope(calendar:string,subject:unknown){if(!positive.test(calendar)||typeof subject!=="string"||!subject||subject==="2vxsx-fae")fail();}
// Keep native values intact for the cross-service revision hash.
function isoTime(value:bigint, divisor:bigint):string|null {
 if(value<=0n)return null;
 const ms=value/divisor;
 if(ms>8640000000000000n)return null;
 return new Date(Number(ms)).toISOString();
}
// Only render the header emitted by the old native writer. Keep user text
// and raw fields intact for edits and compare-and-set.
export function displayProgress(text:string){
 return text.replace(/^(\[Assignee progress \| [a-z0-9-]{1,80} \| )\+(\d{1,3}(?:_\d{3}){6})(?= \| (?:completed|in progress)\]\r?$)/gm,
  (all,prefix,digits)=>{const iso=isoTime(BigInt(digits.replaceAll("_","")),1000000n);return iso?prefix+iso:all});
}

export function presentTodoRead(name:string,value:unknown):unknown{
 if(!/^icevent_private_(my_assigned_todos?|get_todo|calendar_todos|todos?|sub_todos)$/.test(name))return value;
 function render(item:unknown):unknown{
  if(!item||typeof item!=="object"||Array.isArray(item))return item;
  const row=item as Record<string,unknown>, result={...row};
  const due=row.dueAt??row.duedate, done=row.completedAt??row.donetime;
  if(typeof due==="string"&&/^\d{1,12}$/.test(due))result.dueAtIso=isoTime(BigInt(due)*1000n,1n);
  if(typeof done==="string"&&/^-?\d{1,21}$/.test(done)){
   const finished=row.status==="done"||(row.status&&typeof row.status==="object"&&Object.hasOwn(row.status,"done"));
   result.completedAtIso=finished?isoTime(BigInt(done),1000000n):null;
  }
  if(typeof row.description==="string"){
   const visible=displayProgress(row.description);
   if(visible!==row.description)result.displayDescription=visible;
  }
  if(typeof row.descriptionPreview==="string")result.descriptionPreview=displayProgress(row.descriptionPreview);
  return result;
 }
 if(Array.isArray(value))return value.map(render);
 if(value&&typeof value==="object"&&"items" in value&&Array.isArray(value.items))return {...value,items:value.items.map(render)};
 return render(value);
}
export function projectAssignedTodo(row:any,calendar:string,subject:string){
 scope(calendar,subject);
 if(!row||typeof row.id!=="bigint"||!nat.test(String(row.id))||row.calendar!==BigInt(calendar)||row.assignee!==subject||
    typeof row.todo!=="string"||typeof row.description!=="string"||typeof row.duedate!=="bigint"||row.duedate<0n||typeof row.donetime!=="bigint"||
    typeof row.parent!=="bigint"||row.parent<0n||typeof row.ispublic!=="boolean")fail();
 const status=tag(row.status,statusNames),kind=tag(row.ttype,types);
 const projection={id:String(row.id),calendar,assignee:subject,title:row.todo,description:row.description,dueAt:String(row.duedate),completedAt:String(row.donetime),status,kind,
  parent:String(row.parent),isPublic:row.ispublic,priority:tag(row.priority,["low","medium","high"])};
 return {...projection,revision:hash([projection.id,calendar,subject,projection.title,projection.description,projection.dueAt,projection.completedAt,status,kind]),
  dueAtIso:isoTime(row.duedate*1000n,1n),
  completedAtIso:status==="done"?isoTime(row.donetime,1000000n):null,
  ordinaryProgressCandidate:["task","issue"].includes(kind)&&status!=="done",readOnly:true};
}
export async function readAssignedTodo(core:Actor,operation:string,calendar:string,subject:string|undefined,input:Record<string,string>){
 scope(calendar,subject);
 const who=subject!;
 if(operation==="my_assigned_todo"){
  const id=input.todoId;
  if(!nat.test(id))fail();
  const result=await core.getTodo(BigInt(id));
  if(!result||Object.keys(result).length!==1||!Object.hasOwn(result,"ok")||result.ok?.id!==BigInt(id))fail();
  return projectAssignedTodo(result.ok,calendar,who);
 }
 if(operation!=="my_assigned_todos"||!["0","1","2"].includes(input.status)||!nat.test(input.page??"0")||BigInt(input.page??"0")>99n)fail();
 const page=Number(input.page??"0"),expected=statusNames[Number(input.status)];
 // The service's Page helper treats page 0 and page 1 as the first page.
 // Translate the public zero-based index to native one-based exactly once.
 const rows=await core.getCalendarTodos(BigInt(calendar),[],{[expected]:null},BigInt(page)+1n);
 if(!Array.isArray(rows)||rows.length>100)fail();
 const items=[],seen=new Set<string>();
 for(const row of rows){
  if(!row||row.calendar!==BigInt(calendar)||typeof row.id!=="bigint"||!nat.test(String(row.id))||seen.has(String(row.id))||typeof row.assignee!=="string"||tag(row.status,statusNames)!==expected)fail();
  seen.add(String(row.id));
  if(row.assignee===who){const {description,title,...summary}=projectAssignedTodo(row,calendar,who);items.push({...summary,title:title.slice(0,300),descriptionPreview:description.slice(0,1000)});}
 }
 return {calendar,assignee:who,status:expected,items,nextPage:rows.length&&page<99?String(page+1):null,
  coverage:rows.length===0?"empty_visible_page":page===99?"page_limit_reached":"bounded_visible_page",readOnly:true,
  limitation:"Only exact assignee matches on this caller-visible Calendar page. Owner-only tasks are excluded. Managed projections and special tasks are not approved for status updates by this read."};
}
