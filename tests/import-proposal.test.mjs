import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stageSummaryProposal,stageRouteProposal} from '../dist/importProposal.js';
const sec=s=>String(Date.parse(s)/1000);
const current={calendar:'1',id:'7',code:'TEST',arrive:sec('2027-05-10T12:00:00Z'),departure:sec('2027-05-11T12:00:00Z'),tz:'UTC',days:'2',adult:'1',child:'0',infant:'0'};
const draft=()=>({version:1,status:'unsaved',source:{name:'test.xlsx',kind:'excel'},tour:{code:'TEST',arrival:'2027-05-10',departure:'2027-05-11',timezone:'UTC',adult:2,child:0,infant:0},days:[{day:1,date:'2027-05-10',from:'A',via:null,to:'B',hotel:'H',restaurant:null,vehicle:null,guide:null,driver:null,bookingNotes:null,sourceReference:'row 1'}],issues:[]});
const opts=()=>({calendar:'1',scanComplete:true,candidates:[{id:'7',calendar:'1',code:'TEST',arrival:'2027-05-10',departure:'2027-05-11'}],decision:{operation:'edit',id:'7',arrive:current.arrive,departure:current.departure,current,fields:['adult']}});
const mock=()=>{const calls=[];return {calls,propose:async(...args)=>{calls.push(args);return {status:'pending',calendar:'1',id:'99',expiresNs:'123'};}}};
test('summary staging forwards reviewed snapshot and selected changes',async()=>{
 const p=mock(),r=await stageSummaryProposal(draft(),opts(),p);
 assert.equal(r.status,'pending_summary');assert.equal(p.calls.length,1);
 assert.deepEqual(p.calls[0][0].draft.values,{adult:'2'});assert.deepEqual(p.calls[0][1],current);
});
test('incomplete scan never calls proposer',async()=>{
 const p=mock(),r=await stageSummaryProposal(draft(),{...opts(),scanComplete:false},p);
 assert.equal(r.status,'blocked');assert.equal(p.calls.length,0);
});
test('route staging forwards verified target snapshot',async()=>{
 const p=mock(),saved={...current,adult:'2'};
 const r=await stageRouteProposal(draft(),saved,saved,[],p);
 assert.equal(r.status,'pending_routes');assert.equal(p.calls.length,1);assert.deepEqual(p.calls[0][1],saved);
});
test('route mismatch and conflict never call proposer',async()=>{
 const p=mock();
 assert.equal((await stageRouteProposal(draft(),current,{...current,adult:'3'},[],p)).status,'blocked');
 assert.equal((await stageRouteProposal(draft(),current,current,[1],p)).status,'blocked');
 assert.equal(p.calls.length,0);
});
