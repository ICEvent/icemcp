// Bounded read-only composition. No new ICEAuth operation or OAuth scope.
// Every downstream request reuses the same authorized Calendar and reader.
import {reviewTourFollowupPage,validateFollowupWindow} from "./tourFollowupReview.js";
import {validReadArguments} from "./readDispatcher.js";
function fail():never{throw Error("Operator review unavailable")}
const positive=/^[1-9][0-9]{0,19}$/, nat=/^(0|[1-9][0-9]{0,19})$/;
const maxDate=253402300799n;
const sources=["tour","receivable","payable","todoNew","todoProgress"] as const;
type Source=typeof sources[number];
type Continuation=Record<Source,string|null>;
type Reader=(name:string,args:Record<string,unknown>,signal?:AbortSignal)=>Promise<unknown>;
const text=(x:unknown)=>typeof x==="bigint"?String(x):typeof x==="string"?x:"";
const scalar=(x:unknown,max=128)=>typeof x==="string"&&x.length<=max&&!/[\u0000-\u001f\u007f]/u.test(x);
const exact=(x:unknown,keys:readonly string[]):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const integer=(x:unknown)=>/^(0|[1-9][0-9]{0,79})$/.test(text(x));
const date=(x:unknown)=>integer(x)&&BigInt(text(x))<=maxDate;
const status=(x:any,allowed:string[])=>x&&typeof x==="object"&&Object.keys(x).length===1&&allowed.includes(Object.keys(x)[0])&&x[Object.keys(x)[0]]===null?Object.keys(x)[0]:fail();
const initial:Continuation={tour:"0",receivable:"0:0",payable:"0:0",todoNew:"0",todoProgress:"0"};
const pageToken="^(0|[1-9][0-9]?)$",financeToken="^(0|[1-9][0-9]?|100):(0|[1-9]|1[0-9])$";
const tokenSchema=(pattern:string)=>({anyOf:[{type:"string",pattern},{type:"null"}]});
export const operatorDailyReviewTool={
 name:"icevent_private_operator_daily_review",
 description:"One bounded page of a unified Calendar operator review: Tour V2 departure/itinerary findings, receivable and payable checks, and open Todos (new/progress). UTC Unix seconds; start/end is departure window, financeStart/financeEnd is record-date window, asOf compares due dates, horizonDays is 7 or 30. Initial request omits continuation; pass nextContinuation unchanged to scan remaining sources. Returns caller-visible, prioritized unsaved items and coverage, not a full report or write approval. Do not automatically retry unavailable sources.",
 annotations:{readOnlyHint:true,destructiveHint:false},
 inputSchema:{type:"object" as const,additionalProperties:false,required:["calendar","start","end","financeStart","financeEnd","asOf","horizonDays"],
  properties:{calendar:{type:"string",pattern:positive.source},start:{type:"string",pattern:positive.source},end:{type:"string",pattern:positive.source},
   financeStart:{type:"string",pattern:positive.source},financeEnd:{type:"string",pattern:positive.source},asOf:{type:"string",pattern:positive.source},horizonDays:{type:"string",enum:["7","30"]},
   continuation:{type:"object",additionalProperties:false,required:[...sources],properties:{tour:tokenSchema(nat.source),receivable:tokenSchema(financeToken),payable:tokenSchema(financeToken),todoNew:tokenSchema(pageToken),todoProgress:tokenSchema(pageToken)}}}}
};
function financePosition(s:string){if(!new RegExp(financeToken).test(s))fail();const [page,offset]=s.split(":");return {page,offset}}
function validToken(s:Source,v:unknown){
 if(v===null)return true;
 if(typeof v!=="string")return false;
 return new RegExp(s==="tour"?nat.source:s==="receivable"||s==="payable"?financeToken:pageToken).test(v);
}
function parse(args:Record<string,unknown>){
 const required=operatorDailyReviewTool.inputSchema.required;
 if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).some(k=>![...required,"continuation"].includes(k))||
   required.some(k=>typeof args[k]!=="string")||!positive.test(String(args.calendar)))fail();
 validateFollowupWindow(args.start,args.end);validateFollowupWindow(args.financeStart,args.financeEnd);
 const q={calendar:String(args.calendar),start:String(args.start),end:String(args.end),financeStart:String(args.financeStart),financeEnd:String(args.financeEnd),asOf:String(args.asOf),horizonDays:String(args.horizonDays)};
 if(!validReadArguments("icevent_private_finance_followup_review",{calendar:q.calendar,kind:"receivable",start:q.financeStart,end:q.financeEnd,asOf:q.asOf,horizonDays:q.horizonDays}))fail();
 const c=args.continuation===undefined?initial:args.continuation;
 if(!exact(c,sources)||sources.some(s=>!validToken(s,c[s]))||sources.every(s=>c[s]===null))fail();
 return {q,continuation:{...c} as Continuation};
}
type Priority="urgent"|"soon"|"routine"|"verify";
type Item={key:string,source:Source,recordId:string,code:string,title:string,priority:Priority,dueAt:string|null,
 timeBasis?:"departure"|"invoice_due"|"todo_due"|"unknown",existingTodoIds?:string[],existingTodos?:{id:string,status?:string,assignee?:string,dueAt:string|null}[],state?:"existing_todo_seen"|"suggestion_only",amount?:{amount:string,currency:string,decimals:number}|null,
 assignee?:string,taskStatus?:string,possibleFindingKey?:string};
type Page={items:Item[],records:number,unknown:number,next:string|null,coverage:string,todos?:TodoMatch[]};
type TodoMatch={id:string,key:string|null,item:Item};
function money(x:any){
 if(x===null||x===undefined)return null;
 if(!x||!integer(x.amount)||typeof x.currency!=="string"||!/^[^\u0000-\u0020\u007f]{1,16}$/u.test(x.currency)||!Number.isInteger(x.decimals)||x.decimals<0||x.decimals>30)fail();
 return {amount:text(x.amount),currency:x.currency,decimals:x.decimals};
}
const tourTitles:Record<string,string>={departure_unknown:"Verify departure details",itinerary_incomplete:"Review incomplete itinerary"};
const tourKey=(id:string,code:string)=>JSON.stringify(["tour",id,code]);
const financeKey=(kind:string,id:string)=>JSON.stringify([kind,id]);
async function tourPage(q:ReturnType<typeof parse>["q"],token:string,reader:Reader):Promise<Page>{
 const result=await reviewTourFollowupPage({calendar:q.calendar,start:q.start,end:q.end,cursor:token,limit:"3"},reader);
 const items:Item[]=[];let unknown=0;
 for(const r of result.tours){
  if(r.selection==="unknown_schedule"||r.selection==="unavailable"){unknown++;continue}
  if("coverage" in r&&(r.selection==="in_window"||r.selection==="undated")&&r.coverage?.itinerary!=="read")unknown++;
  let due:string|null=null;
  if("departures" in r&&r.departures?.length)due=r.departures.map(o=>o.start).sort((a,b)=>BigInt(a)<BigInt(b)?-1:BigInt(a)>BigInt(b)?1:0)[0];
  for(const f of r.findings){
   if(!Object.hasOwn(tourTitles,f.code))fail();
   items.push({key:tourKey(r.tourId,f.code),source:"tour",recordId:r.tourId,code:f.code,title:tourTitles[f.code],
    priority:r.selection==="undated"?"verify":due!==null&&BigInt(due)<=BigInt(q.asOf)+86400n?"urgent":"soon",dueAt:due,timeBasis:due===null?"unknown":"departure"});
  }
 }
 return {items,records:result.tours.length,unknown,next:result.nextCursor,coverage:result.nextCursor===null?"cursor_exhausted":"bounded_visible_records"};
}
const financeTitles:Record<string,string>={overdue:"Review overdue receivable",due_soon:"Review upcoming receivable",due_date_unknown:"Verify invoice due date",pending:"Verify pending or secured invoice payment",unknown_balance:"Verify invoice balance",reconcile:"Reconcile invoice payment status",unpaid:"Verify unpaid expense and payment deadline",secured:"Verify secured expense payment",refunded:"Reconcile expense refund"};
async function financePage(q:ReturnType<typeof parse>["q"],kind:"receivable"|"payable",token:string,reader:Reader):Promise<Page>{
 const {page,offset}=financePosition(token);
 const raw=await reader("icevent_private_finance_followup_review",{calendar:q.calendar,kind,start:q.financeStart,end:q.financeEnd,asOf:q.asOf,horizonDays:q.horizonDays,page,offset}) as any;
 if(!raw||text(raw.calendarId)!==q.calendar||raw.kind!==kind||text(raw.start)!==q.financeStart||text(raw.endExclusive)!==q.financeEnd||text(raw.asOf)!==q.asOf||
    text(raw.dueThrough)!==String(BigInt(q.asOf)+BigInt(q.horizonDays)*86400n)||raw.page!==page||raw.offset!==offset||
    raw.readOnly!==true||raw.tasksPersisted!==false||raw.executionAllowed!==false||!Array.isArray(raw.items)||raw.items.length>3||
    !["bounded_visible_records","empty_page","page_limit_reached"].includes(raw.coverage))fail();
 let next:string|null=null;
 if(raw.nextPage!==null||raw.nextOffset!==null){
  if(typeof raw.nextPage!=="string"||typeof raw.nextOffset!=="string")fail();
  next=raw.nextPage+":"+raw.nextOffset;financePosition(next);
  const progress=Number(raw.nextPage)*20+Number(raw.nextOffset);
  if(progress<=Number(page)*20+Number(offset)||raw.items.length===0||!(raw.nextPage===page&&Number(raw.nextOffset)===Number(offset)+raw.items.length||Number(raw.nextPage)===Number(page)+1&&raw.nextOffset==="0"))fail();
 }
 if((raw.coverage==="empty_page"&&(raw.items.length!==0||next!==null))||(raw.coverage==="page_limit_reached"&&(next!==null||page!=="100"||raw.items.length===0))||
    (raw.coverage==="bounded_visible_records"&&next===null))fail();
 const items:Item[]=[];let unknown=0;const seen=new Set<string>();
 for(const r of raw.items){
  const recordId=kind==="receivable"?r?.invoiceId:text(r?.expenseId);
  if(kind==="receivable"?(!scalar(recordId)||!recordId):!positive.test(recordId))fail();
  if(seen.has(recordId)||!Array.isArray(r.findings)||!r.findings.every((f:unknown)=>typeof f==="string"))fail();seen.add(recordId);
  if(r.selection==="unavailable"){unknown++;continue}
  if(r.selection==="excluded"||r.selection==="paid")continue;
  if(!integer(r.revision))fail();
  let code:string|undefined,priority:Priority="verify",dueAt:string|null=null,amount:null|ReturnType<typeof money>=null;
  if(kind==="receivable"){
   if(r.lifecycle!=="issued"||!["unpaid","partial","overpaid","refunded"].includes(r.paymentStatus))fail();
   if(r.dueAt!==null){if(!date(r.dueAt)||text(r.dueAt)==="0")fail();dueAt=text(r.dueAt)}
   if(r.selection==="unknown_balance"||r.selection==="reconcile"){
    if(r.outstanding!==null)fail();
    code=r.selection;unknown++;
   }else{
    amount=money(r.outstanding);
    const total=money(r.recordedTotal),settled=money(r.settledRecorded);
    if(!amount||!total||!settled||amount.currency!==total.currency||amount.currency!==settled.currency||amount.decimals!==total.decimals||amount.decimals!==settled.decimals||
       BigInt(amount.amount)+BigInt(settled.amount)!==BigInt(total.amount)||
       !["unpaid","partial"].includes(r.paymentStatus)||(r.paymentStatus==="unpaid"&&settled.amount!=="0")||(r.paymentStatus==="partial"&&(settled.amount==="0"||amount.amount==="0")))fail();
    const expected=amount.amount==="0"?"zero_balance":dueAt===null?"due_date_unknown":BigInt(dueAt)<BigInt(q.asOf)?"overdue":BigInt(dueAt)<=BigInt(raw.dueThrough)?"due_soon":"not_due";
    if(expected!==r.selection)fail();
    if(r.findings.includes("verify_pending_or_secured_payment_before_contact"))code="pending";
    else if(["overdue","due_soon","due_date_unknown"].includes(expected))code=expected;
    if(expected==="overdue")priority="urgent";else if(expected==="due_soon")priority="soon";
    if(expected==="due_date_unknown")unknown++;
   }
  }else{
   if(r.lifecycle!=="posted"||r.selection!=="payment_review"||!["unpaid","secured","refunded"].includes(r.paymentStatus)||r.dueAt!==null||r.outstanding!==null)fail();
   code=r.paymentStatus;unknown++;
  }
  if(code)items.push({key:financeKey(kind,recordId),source:kind,recordId,code,title:financeTitles[code],priority,dueAt,amount,timeBasis:dueAt===null?"unknown":"invoice_due"});
 }
 return {items,records:raw.items.length,unknown,next,coverage:raw.coverage};
}
function matchTodo(row:any):string|null{
 // Only the exact existing pilot templates and tags count as a possible link.
 // This is a visible text match, not a provenance proof or a claim-store check.
 if(!Array.isArray(row.tags)||typeof row.description!=="string"||typeof row.todo!=="string")return null;
 if(row.tags.includes("tour-v2-followup")){
  const m=/^Review Tour V2 #([1-9][0-9]{0,19})\. Evidence: [a-f0-9]{64}$/.exec(row.description);
  if(m)for(const [code,title] of Object.entries(tourTitles))if(row.todo===title+" (Tour V2 #"+m[1]+")")return tourKey(m[1],code);
 }
 if(row.tags.includes("finance-followup")){
  const m=/^Review (invoice|expense) (.+) in authorized Ledger\. Evidence: [a-f0-9]{64}$/.exec(row.description);
  if(m&&Object.values(financeTitles).includes(row.todo)&&(m[1]==="invoice"?scalar(m[2])&&!!m[2]:positive.test(m[2])))
   return financeKey(m[1]==="invoice"?"receivable":"payable",m[2]);
 }
 return null;
}
async function todoPage(q:ReturnType<typeof parse>["q"],source:"todoNew"|"todoProgress",token:string,reader:Reader):Promise<Page>{
 const raw=await reader("icevent_private_todos",{calendar:q.calendar,status:source==="todoNew"?"0":"1",page:String(Number(token)+1)});
 if(!Array.isArray(raw)||raw.length>100)fail();
 const todos:TodoMatch[]=[];const seen=new Set<string>();
 for(const row of raw){
  const id=text(row?.id);
  if(!nat.test(id)||seen.has(id)||text(row?.calendar)!==q.calendar||!date(row.duedate)||typeof row.todo!=="string"||typeof row.assignee!=="string")fail();
  seen.add(id);
  const taskStatus=status(row.status,["new","progress"]),nativePriority=status(row.priority,["low","medium","high"]);
  if(taskStatus!==(source==="todoNew"?"new":"progress"))fail();
  const dueAt=text(row.duedate)==="0"?null:text(row.duedate);
  const priority:Priority=nativePriority==="high"||dueAt!==null&&BigInt(dueAt)<=BigInt(q.asOf)?"urgent":nativePriority==="medium"||dueAt!==null&&BigInt(dueAt)<=BigInt(q.asOf)+BigInt(q.horizonDays)*86400n?"soon":"routine";
  const possibleFindingKey=matchTodo(row);
  todos.push({id,key:possibleFindingKey,item:{key:JSON.stringify(["todo",id]),source,recordId:id,code:"open_todo",title:row.todo.slice(0,300),priority,dueAt,timeBasis:dueAt===null?"unknown":"todo_due",assignee:row.assignee.slice(0,256),taskStatus,...(possibleFindingKey?{possibleFindingKey}:{})}});
 }
 return {items:[],todos,records:raw.length,unknown:0,next:raw.length&&token!=="99"?String(Number(token)+1):null,coverage:raw.length===0?"empty_page":token==="99"?"page_limit_reached":"bounded_visible_records"};
}
const order:Record<Priority,number>={urgent:0,soon:1,verify:2,routine:3};
export async function reviewOperatorDailyPage(args:Record<string,unknown>,reader:Reader,timeoutMs=40000){
 if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>40000)fail();
 const {q,continuation}=parse(args);
 const pages=await Promise.all(sources.map(async source=>{
  const token=continuation[source];
  if(token===null)return null;
  const controller=new AbortController();
  let timer:ReturnType<typeof setTimeout>|undefined;
  const read:Reader=(name,input)=>{if(controller.signal.aborted)fail();return reader(name,input,controller.signal)};
  try{
   const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error("Review source timed out"))},timeoutMs)});
   const work=source==="tour"?tourPage(q,token,read):source==="receivable"||source==="payable"?financePage(q,source,token,read):todoPage(q,source,token,read);
   return await Promise.race([work,deadline]);
  }catch{return {items:[],records:0,unknown:0,next:token,coverage:"unavailable"} as Page}
  finally{clearTimeout(timer);controller.abort()}
 }));
 if(pages.every(p=>p===null||p.coverage==="unavailable"))fail();
 const nextContinuation={...continuation};
 const items:Item[]=[],todos:TodoMatch[]=[];
 const coverage:Record<string,unknown>={};
 for(const [i,source] of sources.entries()){
  const page=pages[i];
  if(!page){coverage[source]={status:"skipped_by_continuation",records:null,unknown:null};continue}
  coverage[source]={status:page.coverage,records:page.coverage==="unavailable"?null:page.records,unknown:page.coverage==="unavailable"?null:page.unknown};
  nextContinuation[source]=page.next;items.push(...page.items);todos.push(...page.todos??[]);
 }
 // A Todo can move between new/progress while scanning. Conflicting copies
 // must not be used to mark a finding as already represented.
 const groups=new Map<string,TodoMatch[]>();
 for(const todo of todos)groups.set(todo.id,[...groups.get(todo.id)??[],todo]);
 const conflicts:string[]=[];
 for(const [id,group] of groups){
  if(group.length!==1){conflicts.push(id);continue}
  const todo=group[0],finding=items.find(i=>i.key===todo.key);
  if(finding){
   finding.existingTodoIds=[...finding.existingTodoIds??[],id];finding.existingTodos=[...finding.existingTodos??[],{id,status:todo.item.taskStatus,assignee:todo.item.assignee,dueAt:todo.item.dueAt}];finding.state="existing_todo_seen";
   if(order[todo.item.priority]<order[finding.priority])finding.priority=todo.item.priority;
  }else items.push(todo.item);
 }
 for(const item of items)if(item.source==="tour"||item.source==="receivable"||item.source==="payable"){
  item.state??="suggestion_only";item.existingTodoIds??=[];item.existingTodos??=[];
 }
 items.sort((a,b)=>order[a.priority]-order[b.priority]||(a.dueAt===b.dueAt?0:a.dueAt===null?1:b.dueAt===null?-1:BigInt(a.dueAt)<BigInt(b.dueAt)?-1:1)||a.key.localeCompare(b.key));
 return {calendar:q.calendar,departureWindow:{start:q.start,endExclusive:q.end},financeRecordWindow:{start:q.financeStart,endExclusive:q.financeEnd},
  asOf:q.asOf,horizonDays:q.horizonDays,items,coverage,conflictingTodoIds:conflicts,nextContinuation:sources.every(s=>nextContinuation[s]===null)?null:nextContinuation,
  readOnly:true,tasksPersisted:false,executionAllowed:false,retryAutomatically:false,
  limitations:["Page-local caller-visible observations only; not an atomic all-Calendar scan. Follow continuation and merge stable keys and possibleFindingKey across pages; conflicting snapshots require recheck. Never treat unknown or an empty visible page as proof of no work.",
   "Existing Todo links are exact visible template/tag matches, not durable claim verification. An unmatched suggestion may already have a Todo on another page. Do not create, close or retry tasks from this report.",
   "Open Todos belong to the Calendar, not necessarily the current operator. Finance record-date windows exclude older records; extend explicitly when needed. Expense due dates and outstanding balances are unknown."]};
}
