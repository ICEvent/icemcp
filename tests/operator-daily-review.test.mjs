import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createMcpServer} from '../dist/createServer.js';
import {iceauthReader} from '../dist/iceauthReader.js';
import {reviewOperatorDailyPage,operatorDailyReviewTool} from '../dist/operatorDailyReview.js';
const args={calendar:'682',start:'1900',end:'90000',financeStart:'100',financeEnd:'3000',asOf:'2000',horizonDays:'7'};
const hash='a'.repeat(64),money=amount=>({amount:String(amount),currency:'CAD',decimals:2});
const invoice={invoiceId:'INV-1',revision:'10',lifecycle:'issued',paymentStatus:'partial',dueAt:'1000',selection:'overdue',recordedTotal:money(1000),settledRecorded:money(200),outstanding:money(800),findings:['follow_up_overdue_receivable']};
const expense={expenseId:'4',revision:'2',lifecycle:'posted',paymentStatus:'unpaid',dueAt:null,outstanding:null,recordedTotal:money(500),selection:'payment_review',findings:['verify_unpaid_expense_and_due_date']};
const todo=(id,extra={})=>({id,calendar:'682',todo:'Open task '+id,description:'',tags:[],status:{new:null},priority:{low:null},duedate:'0',assignee:'ops',...extra});
const finance=(q,items,extra={})=>({calendarId:q.calendar,kind:q.kind,start:q.start,endExclusive:q.end,asOf:q.asOf,dueThrough:String(BigInt(q.asOf)+604800n),page:q.page,offset:q.offset,
 nextPage:items.length?String(Number(q.page)+1):null,nextOffset:items.length?'0':null,coverage:items.length?'bounded_visible_records':'empty_page',readOnly:true,tasksPersisted:false,executionAllowed:false,items,...extra});
const context=(id,extra={})=>({calendar:'682',tourId:id,resourceId:'tour:v2:'+id,readOnly:true,executionAllowed:false,tour:{id,calendar:'682',status:'draft'},revision:{status:'read',value:'1'},occurrences:{status:'read',items:[{id:'1',status:'scheduled',start:'3000',timezone:'UTC'}]},itinerary:{status:'read',items:[],days:[]},...extra});
function fixture(overrides={}){
 const calls=[];
 const read=async(name,q,signal)=>{
  calls.push({name,q});assert.equal(q.calendar,args.calendar);assert.ok(signal instanceof AbortSignal);
  if(overrides[name])return overrides[name](q,signal);
  if(name==='icevent_private_tours_v2')return [{id:'7',calendar:'682'}];
  if(name==='icevent_private_tour_business_context_v2')return context(q.id);
  if(name==='icevent_private_finance_followup_review')return finance(q,q.page==='0'?[q.kind==='receivable'?invoice:expense]:[]);
  if(name==='icevent_private_todos'){
   if(q.page!=='0')return [];
   return q.status==='0'?[todo('0',{todo:'Review incomplete itinerary (Tour V2 #7)',description:'Review Tour V2 #7. Evidence: '+hash,tags:['tour-v2-followup']}),
    todo('1',{todo:'Review overdue receivable',description:'Review invoice INV-1 in authorized Ledger. Evidence: '+hash,tags:['finance-followup']}),
    todo('2',{todo:'Review overdue receivable',description:'Review invoice INV-1 in authorized Ledger. Evidence: '+hash}),
    todo('3',{priority:{high:null},duedate:'1500'})]:[todo('4',{status:{progress:null},priority:{medium:null},duedate:'5000'})];
  }
  assert.fail('unexpected operation '+name);
 };
 return {calls,read};
}
test('unified review ranks overdue and departure work, matches exact visible tasks, preserves amounts and unknown expense',async()=>{
 const f=fixture(),r=await reviewOperatorDailyPage(args,f.read);
 assert.equal(r.readOnly,true);assert.equal(r.tasksPersisted,false);assert.equal(r.executionAllowed,false);
 assert.equal(r.items.length,6);assert.deepEqual(r.items.slice(0,3).map(x=>x.priority),['urgent','urgent','urgent']);
 const receivable=r.items.find(x=>x.source==='receivable');assert.deepEqual(receivable.amount,money(800));assert.deepEqual(receivable.existingTodoIds,['1']);
 assert.equal(receivable.state,'existing_todo_seen');assert.equal(receivable.existingTodos[0].assignee,'ops');
 const tour=r.items.find(x=>x.source==='tour');assert.deepEqual(tour.existingTodoIds,['0']);assert.equal(tour.timeBasis,'departure');
 const payable=r.items.find(x=>x.source==='payable');assert.equal(payable.amount,null);assert.equal(payable.dueAt,null);assert.equal(payable.priority,'verify');
 assert.equal(r.coverage.payable.unknown,1);
 assert.ok(r.items.some(x=>x.recordId==='2'&&x.code==='open_todo')); // matching text alone is not a link
 assert.equal(r.items.filter(x=>x.code==='open_todo').length,3);
 assert.deepEqual(r.nextContinuation,{tour:null,receivable:'1:0',payable:'1:0',todoNew:'1',todoProgress:'1'});
 const continuation=await reviewOperatorDailyPage({...args,continuation:r.nextContinuation},f.read);
 assert.equal(continuation.nextContinuation,null);assert.equal(continuation.coverage.tour.status,'skipped_by_continuation');assert.equal(continuation.items.length,0);
 assert.ok(f.calls.every(c=>['icevent_private_tours_v2','icevent_private_tour_business_context_v2','icevent_private_finance_followup_review','icevent_private_todos'].includes(c.name)));
});
test('unavailable data, scope mismatch, inconsistent outstanding and forged pagination fail only affected sources',async()=>{
 const f=fixture({
  icevent_private_tours_v2:()=>[{id:'7',calendar:'999'}],
  icevent_private_finance_followup_review:q=>q.kind==='receivable'?finance(q,[{...invoice,outstanding:money(999)}]):finance(q,[expense]),
  icevent_private_todos:q=>q.status==='0'?[todo('1',{calendar:'999'})]:[]
 });
 const r=await reviewOperatorDailyPage(args,f.read);
 for(const s of ['tour','receivable','todoNew']){assert.equal(r.coverage[s].status,'unavailable');assert.equal(r.coverage[s].records,null)}
 assert.equal(r.items.length,1);assert.equal(r.items[0].source,'payable');assert.equal(r.retryAutomatically,false);
 assert.equal(r.nextContinuation.receivable,'0:0');
 const g=fixture({icevent_private_finance_followup_review:q=>finance(q,[expense],{kind:q.kind,nextPage:'100',nextOffset:'0'})});
 const more=await reviewOperatorDailyPage(args,g.read);assert.equal(more.coverage.payable.status,'unavailable');
 await assert.rejects(reviewOperatorDailyPage(args,async()=>{throw Error('denied')}));
});
test('pending invoice, partial Tour coverage, duplicate open Todo status and page limits stay explicit',async()=>{
 const f=fixture({
  icevent_private_tour_business_context_v2:q=>context(q.id,{itinerary:{status:'unavailable'}}),
  icevent_private_finance_followup_review:q=>q.kind==='receivable'?finance(q,[{...invoice,findings:[...invoice.findings,'verify_pending_or_secured_payment_before_contact']}],{nextPage:null,nextOffset:null,coverage:'page_limit_reached'}):finance(q,[]),
  icevent_private_todos:q=>[todo('1',{status:q.status==='0'?{new:null}:{progress:null},todo:'Review overdue receivable',description:'Review invoice INV-1 in authorized Ledger. Evidence: '+hash,tags:['finance-followup']})]
 });
 const r=await reviewOperatorDailyPage({...args,continuation:{tour:'0',receivable:'100:0',payable:'0:0',todoNew:'0',todoProgress:'0'}},f.read);
 assert.equal(r.coverage.tour.unknown,1);assert.equal(r.coverage.receivable.status,'page_limit_reached');assert.deepEqual(r.conflictingTodoIds,['1']);
 assert.equal(r.items[0].code,'pending');assert.equal(r.items[0].state,'suggestion_only');
});
test('strict arguments and independent deadline; no automatic retry or hidden source continuation',async()=>{
 const f=fixture();
 for(const change of [{calendar:'0'},{asOf:'0'},{horizonDays:'8'},{financeEnd:'100'},{create:true},{continuation:{tour:'0'}},{continuation:{tour:null,receivable:'0:99',payable:null,todoNew:null,todoProgress:null}},{continuation:{tour:null,receivable:null,payable:null,todoNew:null,todoProgress:null}}]){
  await assert.rejects(reviewOperatorDailyPage({...args,...change},f.read));
 }
 assert.equal(f.calls.length,0);
 let aborted=false;
 const g=fixture({icevent_private_finance_followup_review:(q,signal)=>q.kind==='receivable'?new Promise((_,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(Error('aborted'))},{once:true})):finance(q,[])});
 const r=await reviewOperatorDailyPage(args,g.read,20);
 assert.equal(r.coverage.receivable.status,'unavailable');assert.equal(aborted,true);assert.equal(g.calls.filter(x=>x.q.kind==='receivable').length,1);
});
test('MCP exposes one new remote-only read tool, routes only existing authorized operations and denies unapproved calendars',async()=>{
 const calls=[];
 const f=fixture();
 const reader=iceauthReader({issuer:'https://auth.example',key:randomBytes(32).toString('base64url'),token:'token',resources:['calendar:682'],fetcher:async(url,opts)=>{
  assert.equal(url,'https://auth.example/internal/read');
  const req=JSON.parse(opts.body);calls.push(req);
  return Response.json({result:await f.read('icevent_private_'+req.operation,{calendar:req.calendar,...req.input},opts.signal)});
 }});
 for(const [publicOnly,remote] of [[false,true],[true,true],[false,false]]){
  const server=createMcpServer(publicOnly,remote?reader:async()=>assert.fail('unexpected reader')),client=new Client({name:'operator',version:'1'}),[a,b]=InMemoryTransport.createLinkedPair();
  try{
   await server.connect(a);await client.connect(b);
   const tool=(await client.listTools()).tools.find(x=>x.name===operatorDailyReviewTool.name);
   if(!publicOnly&&remote){
    assert.equal(tool.annotations.readOnlyHint,true);
    const result=await client.callTool({name:tool.name,arguments:args});assert.notEqual(result.isError,true);assert.equal(JSON.parse(result.content[0].text).items.length,6);
    const count=calls.length;
    assert.equal((await client.callTool({name:tool.name,arguments:{...args,calendar:'999'}})).isError,true);assert.equal(calls.length,count);
   }else{
    assert.equal(tool,undefined);assert.equal((await client.callTool({name:operatorDailyReviewTool.name,arguments:args})).isError,true);
   }
  }finally{await client.close();await server.close()}
 }
 assert.ok(calls.every(c=>c.calendar==='682'&&['tours_v2','tour_business_context_v2','finance_followup_review','todos'].includes(c.operation)));
});
test('a tagged Todo from a different page carries its possible source key for merging, not a proven claim',async()=>{
 const f=fixture(),r=await reviewOperatorDailyPage({...args,continuation:{tour:null,receivable:null,payable:null,todoNew:'0',todoProgress:null}},f.read);
 assert.equal(r.items.find(x=>x.recordId==='0').possibleFindingKey,JSON.stringify(['tour','7','itinerary_incomplete']));
 assert.equal(r.items.find(x=>x.recordId==='1').possibleFindingKey,JSON.stringify(['receivable','INV-1']));
 assert.equal(r.items.find(x=>x.recordId==='2').possibleFindingKey,undefined);
 assert.equal(r.coverage.receivable.status,'skipped_by_continuation');
});
