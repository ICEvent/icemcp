import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {componentTools} from '../dist/componentTools.js';
import {privateTools} from '../dist/readDispatcher.js';

const prefix='icevent_private_';
const positive=v=>typeof v==='string'&&/^[1-9][0-9]{0,19}$/.test(v);
export function parseAgentSmokeArgs(args){
 let tourId,draftFile;
 for(const arg of args){
  if(arg==='--expiry'||arg==='--revoke')continue;
  if(arg.startsWith('--tour-id=')&&tourId===undefined){tourId=arg.slice(10);if(!positive(tourId))throw Error('Invalid Tour V1 ID');}
  else if(arg.startsWith('--draft-file=')&&draftFile===undefined){draftFile=arg.slice(13);if(!draftFile)throw Error('Missing draft file');}
  else throw Error('Unknown or repeated smoke option');
 }
 if(draftFile){
  const stat=statSync(draftFile);
  if(!stat.isFile()||stat.size>2*1024*1024)throw Error('Invalid draft file');
 }
 return {tourId,draft:draftFile?JSON.parse(readFileSync(draftFile,'utf8')):undefined};
}
export const syntheticDraft=()=>({version:1,status:'unsaved',source:{name:'synthetic-smoke.xlsx',kind:'excel'},
 tour:{code:'SMOKE-ONLY',arrival:'2027-05-01',departure:'2027-05-02',timezone:'America/Vancouver',adult:null,child:0,infant:0},
 days:[],issues:[]});

export async function checkAgentTools(client,{calendar,tourId,draft=syntheticDraft()},log=console.log){
 if(!positive(calendar)||(tourId!==undefined&&!positive(tourId)))throw Error('Invalid smoke target');
 const tool=async(name,args)=>client.callTool({name:prefix+name,arguments:args});
 const read=async(name,args)=>{
  const r=await tool(name,args);
  // Do not print the returned data or upstream error body.
  assert(!r.isError,'Agent tool failed: '+name);
  assert.equal(r.content.length,1);assert.equal(r.content[0].type,'text');
  return JSON.parse(r.content[0].text);
 };
 const expected=[...new Set([...privateTools.map(t=>t.name),...componentTools.map(t=>t.name),...['authorization_status','calendars','validate_tour_draft','audit_records','compare_tour_draft','get_event','tour_followup_review_v2','operator_daily_review'].map(n=>prefix+n)])].sort();
 const tools=(await client.listTools()).tools;
 assert.deepEqual(tools.map(t=>t.name).sort(),expected);
 for(const name of ['validate_tour_draft','audit_records','compare_tour_draft','tour_followup_review_v2','operator_daily_review']){
  const t=tools.find(t=>t.name===prefix+name);assert.equal(t.annotations?.readOnlyHint,true);
 }
 log('PASS '+expected.length+' private read-only tools discovered');
 const validation=await read('validate_tour_draft',{draft});
 assert.equal(validation.status,'unsaved_validation');
 assert.equal(validation.valid,true);
 assert.equal(validation.requiresConfirmation,true);
 const invalid=await read('validate_tour_draft',{draft:{...syntheticDraft(),status:'saved'}});
 assert.equal(invalid.valid,false);
 log('PASS valid/invalid Tour Draft validation');
 const audit=await read('audit_records',{kind:'calendars'});
 assert.equal(audit.status,'audit_only');
 assert.equal(audit.scope.kind,'calendars');
 assert.ok(audit.checkedIds.includes(calendar));
 assert.equal(audit.requiresHumanReview,true);
 assert.equal(audit.nextRequest,null); // CLI grant must contain exactly one calendar.
 log('PASS authorized calendar audit');
 // Rejected scope test never requires a real record in the other calendar.
 const denied=await tool('compare_tour_draft',{calendar:calendar==='1'?'2':'1',id:tourId??'1',draft});
 assert.equal(denied.isError,true);
 log('PASS comparison rejects unauthorized calendar');
 const deniedDaily=await tool('operator_daily_review',{calendar:calendar==='1'?'2':'1',start:'100',end:'200',financeStart:'100',financeEnd:'200',asOf:'200',horizonDays:'7'});
 assert.equal(deniedDaily.isError,true);
 log('PASS operator review rejects unauthorized calendar');
 if(!tourId){
  log('SKIP selected Tour V1 comparison: provide --tour-id=EVENT_ID');
  return {comparison:'skipped'};
 }
 const compared=await read('compare_tour_draft',{calendar,id:tourId,draft});
 assert.equal(compared.status,'unsaved_comparison');
 assert.equal(compared.calendar,calendar);assert.equal(compared.id,tourId);
 assert.equal(compared.requiresConfirmation,true);
 assert.ok(Array.isArray(compared.routes)&&Array.isArray(compared.uncomparedFields));
 assert.ok(compared.uncomparedFields.includes('hotel'));
 if(draft.tour.adult===null)assert.equal(compared.summary.adult.status,'source_unknown');
 log('PASS selected Tour V1 read-only comparison');
 return {comparison:'passed'};
}
