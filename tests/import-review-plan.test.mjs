import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildImportReviewPlan} from '../dist/importReviewPlan.js';
const draft=()=>({version:1,status:'unsaved',source:{name:'test.xlsx',kind:'excel'},tour:{code:'TEST',arrival:'2027-05-10',departure:'2027-05-11',timezone:'UTC',adult:2,child:0,infant:0},days:[],issues:[]});
const arrive=String(Date.parse('2027-05-10T12:00:00Z')/1000),departure=String(Date.parse('2027-05-11T12:00:00Z')/1000);
const candidate={id:'7',calendar:'1',code:'TEST',arrival:'2027-05-10',departure:'2027-05-11'};
const opts=()=>({calendar:'1',scanComplete:true,candidates:[candidate],decision:{operation:'review'}});
const create={operation:'create',arrive,departure,acknowledgeCandidates:true};
test('invalid draft cannot generate a plan',()=>{
 assert.equal(buildImportReviewPlan({...draft(),status:'saved'},opts()).status,'invalid');
});
test('review lists candidates without generating write arguments',()=>{
 const r=buildImportReviewPlan(draft(),opts());
 assert.equal(r.status,'needs_decision');assert.equal(r.match.matches.length,1);assert.equal(r.summary,undefined);
});
test('incomplete scan blocks create',()=>{
 assert.equal(buildImportReviewPlan(draft(),{...opts(),scanComplete:false,decision:create}).status,'needs_complete_scan');
});
test('create requires explicit acknowledgement and blocks routes',()=>{
 assert.throws(()=>buildImportReviewPlan(draft(),{...opts(),decision:{...create,acknowledgeCandidates:false}}));
 const r=buildImportReviewPlan(draft(),{...opts(),decision:create});
 assert.equal(r.status,'unsaved_plan');assert.equal(r.summary.args.draft.operation,'create');assert.equal(r.routeStage.status,'blocked_until_summary_verified');assert.equal(r.requiresFreshRead,true);
});
test('edit rejects unreviewed and cross-calendar targets',()=>{
 const decision={operation:'edit',id:'7',arrive,departure,current:{},fields:['adult']};
 assert.throws(()=>buildImportReviewPlan(draft(),{...opts(),candidates:[{...candidate,calendar:'2'}],decision}));
});
test('edit prepares selected changes without modifying source',()=>{
 const d=draft(),before=structuredClone(d);
 const current={calendar:'1',id:'7',code:'TEST',arrive,departure,tz:'UTC',days:'2',adult:'1',child:'0',infant:'0'};
 const r=buildImportReviewPlan(d,{...opts(),decision:{operation:'edit',id:'7',arrive,departure,current,fields:['adult']}});
 assert.deepEqual(r.summary.args.draft.values,{adult:'2'});assert.deepEqual(d,before);
});
