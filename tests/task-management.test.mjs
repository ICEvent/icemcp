import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createMcpServer} from '../dist/createServer.js';
import {iceauthReader} from '../dist/iceauthReader.js';
import {taskTools} from '../dist/taskTools.js';
const name='icevent_private_create_todo_with_subs';
const args={calendar:'682',title:'1226SYB26 出团跟进',description:'',priority:'high',dueDate:'0',requestId:randomUUID(),confirmed:true,subs:['核实人数']};
async function connect(t,options={},publicOnly=false){
 const calls=[];
 const reader=iceauthReader({issuer:'https://example.org',key:'A'.repeat(43),token:'test',resources:['calendar:682'],fetcher:async(url,init)=>{
  calls.push([url,JSON.parse(init.body)]);
  return Response.json({result:{status:'saved',todoId:'1',subTodoIds:['2']}});
 },...options});
 const server=createMcpServer(publicOnly,reader),client=new Client({name:'test',version:'1'});
 const [left,right]=InMemoryTransport.createLinkedPair();
 await server.connect(left);await client.connect(right);
 t.after(async()=>{await client.close();await server.close()});
 return {client,calls,names:(await client.listTools()).tools.map(t=>t.name)};
}
test('default off and public isolation',async t=>{
 for(const r of [await connect(t),await connect(t,{taskCalendar:'682',allowTaskWrite:true},true)])
  assert.ok(!r.names.includes(name));
});
test('separate consent challenge, no writes on read grant',async t=>{
 const {client,calls,names}=await connect(t,{taskCalendar:'682',taskChallenge:'Bearer scope="icevent.read icevent.todo.manage"'});
 assert.ok(names.includes(name));assert.ok(names.includes('icevent_private_calendar_todos'));assert.ok(names.includes('icevent_private_get_todo'));
 const result=await client.callTool({name,arguments:args});
 assert.ok(result.isError);assert.ok(result._meta['mcp/www_authenticate']);assert.equal(calls.length,0);
});
test('remote MCP validates and dispatches all three operations',async t=>{
 const {client,calls,names}=await connect(t,{taskCalendar:'682',allowTaskWrite:true});
 for(const bad of [{calendar:'42'},{confirmed:false},{ispublic:true},{priority:'critical'}])
  assert.ok((await client.callTool({name,arguments:{...args,...bad}})).isError);
 assert.equal(calls.length,0);
 const {subs,...fields}=args;
 const expected={id:'1',expectedTitle:args.title,expectedStatus:'new',calendar:'682',requestId:randomUUID(),confirmed:true};
 const commands=[args,{...fields,...expected,expectedRevision:"a".repeat(64)},{...expected,requestId:randomUUID(),status:'done'}];
 for(const [i,tool] of taskTools.entries()){
  assert.ok(names.includes(tool.name));
  const result=await client.callTool({name:tool.name,arguments:commands[i]});
  assert.match(result.content[0].text,/saved/);
  const {calendar,...input}=commands[i];
  assert.deepEqual(calls[i],['https://example.org/internal/task-write',{calendar,operation:tool.name.slice(16),input}]);
 }
});
test('selected mode only forwards writes to signed calendar IDs',async t=>{
 const {client,calls}=await connect(t,{taskCalendar:'selected',resources:['calendar:117','calendar:685'],allowTaskWrite:true});
 for(const calendar of ['117','685','682']){
  const result=await client.callTool({name,arguments:{...args,calendar,requestId:randomUUID()}});
  assert.equal(Boolean(result.isError),calendar==='682');
 }
 assert.deepEqual(calls.map(c=>c[1].calendar),['117','685']);
});
import {lookupBusiness} from '../dist/businessAccess.js';
test('server proof never appears in MCP results or discovery, and is forwarded only on the approved write route',async t=>{
 const approval={permission:'icevent.todo.manage',approvalId:'p'.repeat(43)};
 const proof=await lookupBusiness('https://example.org','key','token',async(url,init)=>{
  assert.equal(url,'https://example.org/internal/read');assert.equal(init.headers['x-iceauth-business-lookup'],'1');
  return Response.json({approval});
 });
 assert.deepEqual(proof,approval);
 const headers=[];
 const {client}=await connect(t,{businessApproval:proof,taskCalendar:'selected',allowTaskWrite:true,fetcher:async(url,init)=>{
  headers.push(init.headers);return Response.json({result:{status:'saved'}});
 }});
 const listing=await client.listTools();
 const result=await client.callTool({name,arguments:args});
 assert.equal(headers[0]['x-iceauth-business-approval'],approval.approvalId);
 assert.ok(!JSON.stringify([result,listing]).includes(approval.approvalId));
 assert.equal(await lookupBusiness('https://example.org','key','token',async()=>Response.json({approval:{...approval,approvalId:'bad'}})),undefined);
});
test('diagnostics distinguish independent approval from MCP availability without writes',async t=>{
 const name='icevent_private_authorization_status';
 const requests=[];
 const status={oauthScopes:['icevent.read'],independentPermission:'icevent.todo.manage',readVersion:7,
  accessExpiresAt:'2026-12-27T14:05:00.000Z',reauthorizeBy:'2026-12-27T14:15:00.000Z',
  refreshIssued:true,renewalWindowOpen:true,calendarIds:['682'],calendar:{id:'682',role:'admin',read:true,todoManagement:'allowed',eventManagement:'not_granted'}};
 for(const allowTaskWrite of [false,true]){
  const {client,names}=await connect(t,{taskCalendar:'selected',allowTaskWrite,fetcher:async(url,init)=>{
   requests.push([url,init.headers['x-iceauth-calendar'],init.headers['x-iceauth-check-access']]);
   return Response.json({status});
  }});
  assert.ok(names.includes(name));
  const result=await client.callTool({name,arguments:{calendar:'682'}});
  const report=JSON.parse(result.content[0].text);
  assert.equal(report.canManageTodos,allowTaskWrite);
  assert.equal(report.canManageEvents,false);
  assert.equal((await client.callTool({name,arguments:{calendar:'42'}})).isError,true);
 }
 assert.deepEqual(requests,Array(2).fill(['https://example.org/internal/read','682','1']));
 assert.ok(!(await connect(t,{},true)).names.includes(name));
});
test('diagnostics discard malformed or secret-bearing replies',async t=>{
 const {client}=await connect(t,{fetcher:async()=>Response.json({status:{access_token:'private-secret'}})});
 const result=await client.callTool({name:'icevent_private_authorization_status',arguments:{}});
 assert.ok(result.isError);assert.ok(!JSON.stringify(result).includes('private-secret'));
});
test('dual approvals expose both tool families and isolate task proof',async t=>{
 const approval=['icevent.todo.manage','icevent.event.write'].map((permission,i)=>({permission,approvalId:String(i).repeat(43)}));
 const businessApproval=await lookupBusiness('https://example.org','key','token',async()=>Response.json({approval}));
 assert.deepEqual(businessApproval,approval);
 const headers=[];
 const {client}=await connect(t,{businessApproval,taskCalendar:'selected',allowTaskWrite:true,eventWriteCalendar:'selected',allowEventWrite:true,fetcher:async(url,init)=>{
  headers.push(init.headers);
  return Response.json({result:{status:'saved',todoId:'1',subTodoIds:['2']}});
 }});
 const listing=await client.listTools();
 for(const key of [name,'icevent_private_create_event'])assert.match(listing.tools.find(x=>x.name===key).description,/separate ICEvent/);
 await client.callTool({name,arguments:args});
 assert.equal(headers[0]['x-iceauth-business-approval'],approval[0].approvalId);
 await client.callTool({name:'icevent_private_create_event',arguments:{calendar:'682',requestId:randomUUID(),
  values:{title:'Test',start:'1800000000',end:'1800003600',tz:'America/Vancouver'}}});
 assert.equal(headers[1]['x-iceauth-business-approval'],approval[1].approvalId);
 for(const a of approval)assert.ok(!JSON.stringify(listing).includes(a.approvalId));
});
test('three approvals keep comments off the task route and subtask off the comment route',async t=>{
 const approval=['icevent.todo.manage','icevent.event.write','icevent.todo.comment.write'].map((permission,i)=>({permission,approvalId:String(i).repeat(43)}));
 const businessApproval=await lookupBusiness('https://example.org','key','token',async()=>Response.json({approval}));
 assert.deepEqual(businessApproval,approval);
 const calls=[];
 const {client}=await connect(t,{businessApproval,taskCalendar:'selected',commentCalendar:'selected',allowTaskWrite:true,allowCommentWrite:true,
 resources:['calendar:682','calendar:117'],fetcher:async(url,init)=>{
  calls.push([url,init.headers['x-iceauth-business-approval']]);
  return Response.json({result:{status:'saved'}});
 }});
 const calendar='117',todoId='1';
 for(const [name,fields] of [
  ['list_private_todo_comments',{todoId,offset:'0'}],
  ['append_private_todo_comment',{todoId,text:'准备材料',requestId:randomUUID()}],
  ['create_private_sub_todo',{parentTodoId:todoId,expectedParentTitle:'Parent',expectedParentStatus:'new',requestId:randomUUID(),title:'Child',description:'',assignee:'aaaaa-aa',dueDate:'0',priority:'low'}]
 ]){
  const params={name:'icevent_private_'+name,arguments:{calendar,...fields}};
  assert.ok(!(await client.callTool(params)).isError);
  assert.ok((await client.callTool({...params,arguments:{...params.arguments,calendar:'42'}})).isError);
 }
 const comment=['https://example.org/internal/todo-comment',approval[2].approvalId];
 assert.deepEqual(calls,[comment,comment,['https://example.org/internal/task-write',approval[0].approvalId]]);
});

test('explicit assignee status on a selected calendar, no implicit completion',async t=>{
 const {client,calls}=await connect(t,{taskCalendar:'selected',allowTaskWrite:true,resources:['calendar:42','calendar:682']});
 const name='icevent_private_change_todo_status';
 const start={calendar:'42',id:'2572',assigned:true,expectedTitle:'验证协作流程',expectedStatus:'new',status:'progress',confirmed:true,requestId:randomUUID()};
 for(const bad of [{status:'done'},{calendar:'44'},{confirmed:false},{status:'new'},{completionNote:'not a comment'}])
  assert.ok((await client.callTool({name,arguments:{...start,...bad}})).isError);
 assert.equal(calls.length,0);
 assert.ok(!(await client.callTool({name,arguments:start})).isError);
 assert.equal(calls[0][1].input.assigned,true);
 assert.equal(calls[0][1].calendar,'42');
});

const deadline='icevent_private_set_todo_due_date';
const revision='b'.repeat(64);
const due={calendar:'682',id:'2595',expectedRevision:revision,dueDate:'1798761600',confirmed:true,requestId:randomUUID()};
const current={calendar:'682',id:'2595',revision,todo:'HQ',description:'keep me',priority:{high:null},status:{progress:null},ispublic:false,assignee:'',ttype:{task:null}};
test('deadline tool preserves fields and uses approved revision for the authorized write',async t=>{
 const requests=[];
 const {client,names}=await connect(t,{taskCalendar:'selected',allowTaskWrite:true,fetcher:async(url,init)=>{
  const body=JSON.parse(init.body);
  requests.push(body);
  return Response.json({result:body.operation==='get_todo'?current:{status:'saved'}});
 }});
 assert.ok(names.includes(deadline));
 const res=await client.callTool({name:deadline,arguments:due});
 assert.match(res.content[0].text,/saved/);
 const {calendar,...input}=due;
 assert.deepEqual(requests,[{calendar,operation:'get_todo',input:{id:due.id}},
  {calendar,operation:'update_todo',input:{...input,title:'HQ',expectedTitle:'HQ',expectedStatus:'progress',description:'keep me',priority:'high'}}]);
});
test('missing revision gives a no-write diagnostic. Deadline requires consent and an exact task',async t=>{
 const blocked=await connect(t,{taskCalendar:'682',taskChallenge:'Bearer scope="icevent.todo.manage"'});
 assert.ok((await blocked.client.callTool({name:deadline,arguments:due})).isError);
 assert.equal(blocked.calls.length,0);
 const {client,calls}=await connect(t,{taskCalendar:'682',allowTaskWrite:true});
 const {subs,...legacy}=args;
 const result=await client.callTool({name:'icevent_private_update_todo',arguments:{...legacy,id:'1',expectedStatus:'new',expectedTitle:args.title}});
 assert.match(result.content[0].text,/expectedRevision/);
 for(const patch of [{calendar:'42'},{confirmed:false},{title:'overwrite'},{dueDate:'1798761600000'},{expectedRevision:'invalid'}])
  assert.ok((await client.callTool({name:deadline,arguments:{...due,...patch}})).isError);
 assert.equal(calls.length,0);
 let writes=0,row;
 const other=await connect(t,{taskCalendar:'selected',allowTaskWrite:true,fetcher:async(url)=>{
  if(url.endsWith('/task-write'))writes++;
  return Response.json({result:row});
 }});
 for(const patch of [{revision:'c'.repeat(64)},{calendar:'42'},{id:'1'},{status:{done:null}},{assignee:'someone'},{ispublic:true},{ttype:{issue:null}},{description:null}]){
  row={...current,...patch};
  assert.ok((await other.client.callTool({name:deadline,arguments:due})).isError);
 }
 assert.equal(writes,0);
});
const updated={...current,duedate:due.dueDate,revision:'d'.repeat(64)};
async function lostReceipt(t,after,reply,extra={}){
 const ops=[];
 const {client}=await connect(t,{taskCalendar:'selected',allowTaskWrite:true,...extra,fetcher:async(url,init)=>{
  const {operation}=JSON.parse(init.body);
  ops.push(operation);
  if(operation==='update_todo')return reply();
  if(ops.length===1)return Response.json({result:current});
  if(!after)throw Error('read unavailable');
  return Response.json({result:after});
 }});
 const result=await client.callTool({name:deadline,arguments:due});
 assert.deepEqual(ops,['get_todo','update_todo','get_todo']);
 assert.ok(!result.isError);
 const receipt=JSON.parse(result.content[0].text);
 assert.equal(receipt.writeReceipt,'unknown');
 assert.equal(receipt.retryAutomatically,false);
 assert.equal(receipt.requestId,due.requestId);
 return receipt;
}
test('committed deadline with lost acknowledgement returns observed state without replay',async t=>{
 for(const reply of [()=>{throw new DOMException('late','TimeoutError')},()=>new Response(null,{status:504}),
  ()=>new Response('broken'),()=>Response.json({result:{status:'unconfirmed'}})]){
  const r=await lostReceipt(t,updated,reply);
  assert.equal(r.status,'observed');
  assert.equal(r.observedDueDate,due.dueDate);
 }
});
test('missing or mismatched read-back remains unconfirmed',async t=>{
 for(const patch of [null,{id:'2'},{calendar:'5'},{todo:'changed'},{description:'changed'},{priority:{low:null}},
  {status:{done:null}},{duedate:'0'},{assignee:'other'},{ispublic:true},{ttype:{issue:null}}]){
  const r=await lostReceipt(t,patch&&{...updated,...patch},()=>new Response(null,{status:502}));
  assert.equal(r.status,'unconfirmed');
  assert.equal(r.observedDueDate,undefined);
 }
});
test('deadline errors preserve explicit denials and conflicts without extra reads',async t=>{
 for(const code of [400,401,403,409,200]){
  const ops=[];
  const {client}=await connect(t,{taskCalendar:'selected',allowTaskWrite:true,fetcher:async(url,init)=>{
   ops.push(JSON.parse(init.body).operation);
   return ops.length===1?Response.json({result:current}):Response.json({result:{status:'conflict'}},{status:code});
  }});
  const res=await client.callTool({name:deadline,arguments:due});
  assert.deepEqual(ops,['get_todo','update_todo']);
  if(code===200)assert.equal(JSON.parse(res.content[0].text).status,'conflict');
  else assert.ok(res.isError);
 }
});
test('clearing a deadline is confirmed by exact zero after a lost receipt',async t=>{
 const ops=[];
 const {client}=await connect(t,{taskCalendar:'selected',allowTaskWrite:true,fetcher:async(url,init)=>{
  ops.push(JSON.parse(init.body).operation);
  if(ops.length===2)return new Response(null,{status:408});
  return Response.json({result:ops.length===1?{...current,duedate:'123'}:{...updated,duedate:'0'}});
 }});
 const res=await client.callTool({name:deadline,arguments:{...due,dueDate:'0'}});
 assert.equal(JSON.parse(res.content[0].text).observedDueDate,'0');
 assert.deepEqual(ops,['get_todo','update_todo','get_todo']);
});
test('deadline transport failure does not replay the write',async t=>{
 let writes=0;
 const {client}=await connect(t,{taskCalendar:'selected',allowTaskWrite:true,fetcher:async(url)=>{
  if(url.endsWith('/task-write')){writes++;throw new DOMException('timeout','TimeoutError')}
  return Response.json({result:current});
 }});
 const result=await client.callTool({name:deadline,arguments:{...due,dueDate:'0'}});
 assert.equal(JSON.parse(result.content[0].text).status,'unconfirmed');
 assert.equal(writes,1);
});

test('verified owner mismatch explains the refusal and never calls the writer',async t=>{
 for(const owner of ['owner','another']){
  const requests=[];
  const {client}=await connect(t,{verifiedSubject:'owner',allowTaskWrite:true,taskCalendar:'selected',fetcher:async(url,init)=>{
   requests.push(JSON.parse(init.body).operation);
   return Response.json({result:url.endsWith('/internal/read')?{...current,owner,isTaskOwner:owner!=='owner'}:{status:'saved'}});
  }});
  const row=await client.callTool({name:'icevent_private_get_todo',arguments:{calendar:due.calendar,id:due.id}});
  assert.equal(JSON.parse(row.content[0].text).isTaskOwner,owner==='owner');
  const result=await client.callTool({name:deadline,arguments:due});
  if(owner==='owner'){
   assert.match(result.content[0].text,/saved/);
   assert.deepEqual(requests,['get_todo','get_todo','update_todo']);
  }else{
   assert.equal(result.isError,true);
   assert.match(result.content[0].text,/TASK_OWNER_REQUIRED/);
   assert.deepEqual(requests,['get_todo','get_todo']);
  }
 }
});
