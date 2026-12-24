import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createReadIdls, readDispatcher, privateTools, validReadArguments} from '../dist/readDispatcher.js';
import {IDL} from '@icp-sdk/core/candid';
const c=42n, row={id:7n,calendar:c}, good={calendar:'42',id:'7'};
const names=['calendar','calendar_members','todos','todo','notes','note','contacts','contact','checklists','contracts','sub_events','appointment_slots','activity','appointment','tour_itinerary_v2','invoices','invoice','expenses','expense','schedules','schedule','assets','asset','activity_registrations','calendar_comments'];
test('all 25 added operations are read-only schema entries',()=>{
 for(const n of names){const t=privateTools.find(t=>t.name==='icevent_private_'+n);assert.ok(t,n);assert.equal(t.inputSchema.additionalProperties,false);}
 const idls=createReadIdls(IDL);
 for(const factory of Object.values(idls))assert.ok(factory()._fields.length);
});
const forbidden=()=>assert.fail('unexpected actor call');
const setup=(core={},sol={},ledger={},ram={})=>readDispatcher(['42'],core,sol,ledger,ram);
test('strict input, no broad calendar reads or arbitrary actor methods',async()=>{
 const read=setup(new Proxy({},{get:forbidden}));
 for(const a of [{...good,calendar:'43'},{...good,calendar:'0'},{...good,id:'0'},{...good,id:7},{...good,identity:'x'}])
   await assert.rejects(read('icevent_private_todo',a));
 for(const [n,a] of [['todos',{calendar:'42',status:'3'}],['notes',{calendar:'42',page:'101'}],['invoice',{calendar:'42',invoiceId:'abc\n'}],['expenses',{calendar:'42',start:'10',end:'9'}],['delete_event',good]])
   await assert.rejects(read('icevent_private_'+n,a));
});
test('todo enum, ticket filter and calendar-scoped list',async()=>{
 const read=setup({getCalendarTodos:async(...args)=>{assert.deepEqual(args,[42n,[{ticket:null}],{progress:null},2n]);return [row]}});
 assert.deepEqual(await read('icevent_private_todos',{calendar:'42',status:'1',type:'3',page:'2'}),[row]);
});
test('all record families reject cross-calendar detail',async()=>{
 const other={...row,calendar:43n};
 const read=setup({getTodo:async()=>({ok:other}),getNote:async()=>[other],getContact:async()=>({ok:other}),getEvent:async()=>[other],getSubEvents:forbidden}, {getActivity:async()=>({ok:other}),getAppointment:async()=>({ok:other}),getTourV2:async()=>({ok:other}),getTourItineraryV2:forbidden,listActivityRegistrations:forbidden}, {getExpenseV2:async()=>({ok:{id:7n,calendarId:43n}}),getInvoiceV2:async()=>({ok:{id:'INV-7',calendarId:43n}}),getSchedule:async()=>[{id:7n,owner:{calendar:43n}}],getAsset:async()=>[{id:7n,owner:{principal:'person'}}]});
 for(const n of ['todo','note','contact','sub_events','activity','appointment','tour_itinerary_v2','activity_registrations','expense','schedule','asset'])await assert.rejects(read('icevent_private_'+n,good),undefined,n);
 await assert.rejects(read('icevent_private_invoice',{calendar:'42',invoiceId:'INV-7'}));
});
test('child records validated and denied rows never returned',async()=>{
 for(const children of [[{...row,id:8n,parent:7n,calendar:43n}],[{...row,id:8n,parent:9n}]]){
  await assert.rejects(setup({getEvent:async()=>[row],getSubEvents:async()=>children})('icevent_private_sub_events',good));
 }
 const r=setup({}, {getTourV2:async()=>({ok:row}),getTourItineraryV2:async()=>({ok:{days:[{tourId:8n}],items:[]}})});
 await assert.rejects(r('icevent_private_tour_itinerary_v2',good));
});
test('financial summaries preserve opaque IDs and currencies; native scope checked',async()=>{
 const invoice={id:'INV-007',calendarId:42n,invoiceDate:1n,total:[{amount:1234n,decimals:2,currency:'CAD'}]};
 const read=setup({}, {}, {getInvoiceV2:async id=>{assert.equal(id,'INV-007');return {ok:invoice}},findInvoicesV2:async(cal,filter,page)=>{assert.deepEqual(cal,[42n]);assert.deepEqual(filter.planId,[]);assert.equal(page,1n);assert.equal(filter.end,1n);return [invoice]}});
 assert.deepEqual(await read('icevent_private_invoice',{calendar:'42',invoiceId:'INV-007'}),invoice);
 assert.deepEqual(await read('icevent_private_invoices',{calendar:'42',start:'1',end:'2'}),[invoice]);
});
test('local page cap and calendar comments target',async()=>{
 const list=Array.from({length:51},(_,i)=>({...row,id:BigInt(i+1)}));
 const read=setup({getCalendarNotes:async()=>list},{},{},{getComments:async(target,page)=>{assert.deepEqual(target,{calendar:42n});assert.equal(page,0n);return [{comto:{calendar:43n}}]}});
 assert.equal((await read('icevent_private_notes',{calendar:'42'})).length,50);
 assert.equal((await read('icevent_private_notes',{calendar:'42',page:'1'})).length,1);
 await assert.rejects(read('icevent_private_calendar_comments',{calendar:'42'}));
});
