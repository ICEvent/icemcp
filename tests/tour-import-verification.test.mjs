import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifySummary,prepareVerifiedRoutes} from '../dist/tourImportVerification.js';
const sec=s=>String(Date.parse(s)/1000);
const snapshot=()=>({calendar:'1',id:'7',code:'TEST',arrive:sec('2027-05-10T12:00:00Z'),departure:sec('2027-05-11T12:00:00Z'),tz:'UTC',days:'2',adult:'2',child:'0',infant:'0'});
const draft=()=>({version:1,status:'unsaved',source:{name:'test.xlsx',kind:'excel'},tour:{code:'TEST',arrival:'2027-05-10',departure:'2027-05-11',timezone:'UTC',adult:2,child:0,infant:0},days:[{day:1,date:'2027-05-10',from:'A',via:null,to:'B',hotel:'H',restaurant:null,vehicle:null,guide:null,driver:null,bookingNotes:null,sourceReference:'row 1'}],issues:[]});
test('exact summary read-back verifies',()=>assert.deepEqual(verifySummary(snapshot(),snapshot()),{verified:true,differences:[]}));
test('changed summary blocks route preparation',()=>{
 const r=prepareVerifiedRoutes(draft(),snapshot(),{...snapshot(),adult:'3'},[]);
 assert.equal(r.status,'summary_mismatch');assert.deepEqual(r.differences,['adult']);
});
test('wrong target identity blocks route preparation',()=>{
 for(const patch of [{id:'8'},{calendar:'2'}])assert.equal(prepareVerifiedRoutes(draft(),snapshot(),{...snapshot(),...patch},[]).status,'summary_mismatch');
});
test('existing day conflicts prevent import',()=>{
 const r=prepareVerifiedRoutes(draft(),snapshot(),snapshot(),[1]);
 assert.equal(r.status,'route_conflict');assert.deepEqual(r.conflicts,[1]);
});
test('verified summary prepares unsaved route arguments',()=>{
 const r=prepareVerifiedRoutes(draft(),snapshot(),snapshot(),[]);
 assert.equal(r.status,'unsaved_routes');assert.equal(r.prepared.args.draft.id,'7');assert.equal(r.requiresFreshRead,true);assert.equal(r.prepared.retainedDraft.days[0].hotel,'H');
});
test('unrelated source dates or code are rejected',()=>{
 for(const patch of [{code:'OTHER'},{arrival:'2027-05-09'}]){
  const d=draft();Object.assign(d.tour,patch);
  assert.throws(()=>prepareVerifiedRoutes(d,snapshot(),snapshot(),[]));
 }
});
