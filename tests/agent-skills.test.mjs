import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {privateTools} from '../dist/readDispatcher.js';
import {eventDetailTool,eventWriteTools} from '../dist/eventTools.js';
import {compareDraftTool} from '../dist/tourDraftCompare.js';
import {validateDraftTool} from '../dist/tourDraftTool.js';
import {operatorDailyReviewTool} from '../dist/operatorDailyReview.js';
import {followupReviewTool} from '../dist/tourFollowupReview.js';
import {calendarDiscoveryTool} from '../dist/iceauthReader.js';
const read=name=>readFileSync(new URL('../skills/'+name+'/SKILL.md',import.meta.url),'utf8');
const general=read('icevent'),tour=read('cantop-tour');
const tools=[calendarDiscoveryTool,...privateTools,eventDetailTool,followupReviewTool,operatorDailyReviewTool];
test('skills have matching portable metadata',()=>{
 for(const name of ['icevent','cantop-tour','icevent-audit','icevent-events','icevent-components','icevent-finance']){
  const source=read(name);
  assert.match(source,new RegExp('^---\\nname: '+name+'\\ndescription: [^\\n]+\\n---\\n'));
 }
});
test('general skill references exactly the private data read tools',()=>{
 const names=[...new Set(general.match(/icevent_private_[a-z0-9_]+/g))].sort();
 assert.deepEqual(names,tools.map(t=>t.name).sort());
 assert.equal(tools.length,65);
});
test('documented data tool arguments match live schemas',()=>{
 for(const tool of [...privateTools,followupReviewTool,operatorDailyReviewTool]){
  const row=general.split('\n').find(line=>line.startsWith('| '+tool.name+' |'));
  assert.ok(row,tool.name);
  assert.ok(tool.inputSchema.required.includes('calendar'));
  const args=(row.split('|')[2].match(/[a-zA-Z_]+/g)??[]).filter(word=>['start','end','page','id','cursor','limit','status','type','finished','invoiceId','query','currency','lifecycle','paymentStatus','code','payeeCode','planKind','planId','adult','child','infant','arrive','departure','expectedPlanFingerprint','expectedPreviewFingerprint','occurrenceId','itemId','operationId','changeKind','newStart','newEnd','targetDayId','targetPosition','kind','asOf','horizonDays','offset','financeStart','financeEnd','continuation','todoId'].includes(word));
  assert.deepEqual([...new Set(args)].sort(),Object.keys(tool.inputSchema.properties).filter(k=>k!=='calendar').sort());
  assert.equal(tool.inputSchema.additionalProperties,false);
 }
 assert.deepEqual(calendarDiscoveryTool.inputSchema.required,[]);
 assert.deepEqual(Object.keys(calendarDiscoveryTool.inputSchema.properties),['cursor']);
});
test('tour skill references only supported private tools',()=>{
 for(const name of tour.match(/icevent_private_[a-z0-9_]+/g)??[])assert.ok([...tools,validateDraftTool,compareDraftTool].some(t=>t.name===name),name);
 assert.match(tour,/UNSAVED DRAFT/);
 assert.match(general,/read-only/);
});

test('audit skill documents the fixed audit tool and prohibits writes',()=>{const skill=read('icevent-audit');assert.match(skill,/icevent_private_audit_records/);assert.match(skill,/Never create, update, delete, approve, propose/);assert.match(skill,/not assessed/);assert.match(skill,/nextRequest/);});

test('event skill documents all scoped tools, no automatic retry and explicit delete confirmation',()=>{const skill=read('icevent-events');for(const tool of [eventDetailTool,...eventWriteTools])assert.ok(skill.includes(tool.name));assert.match(skill,/Require explicit user confirmation/);assert.match(skill,/Never automatically retry/);});
