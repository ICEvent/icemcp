import {test} from 'node:test';
import assert from 'node:assert/strict';
import {privateTodoCommentArguments as parse,privateTodoCommentListTool as list} from '../dist/privateTodoCommentTools.js';
test('require exactly one target and preserve old calls',()=>{
 const q={calendar:'42',offset:'0'};
 const target={kind:'invoice',objectId:'INV-7'};
 for(const x of [{todoId:'0'},{target},{target:{kind:'tour',objectId:'7'}}])
  assert.deepEqual(parse(list.name,{...q,...x}),{...q,...x});
 for(const x of [{},{todoId:'7',target},{target:{kind:'event',objectId:'07'}},{target:{kind:'other',objectId:'7'}}])
  assert.throws(()=>parse(list.name,{...q,...x}));
});
import {privateTodoCommentAppendTool as append} from '../dist/privateTodoCommentTools.js';
test('calendar and note threads require canonical scoped identifiers',()=>{
 for(const [name,fields] of [[list.name,{offset:'0'}],[append.name,{requestId:'10101010-1234-4567-89ab-123456789abc',text:'test'}]]){
  const request=(kind,objectId)=>parse(name,{calendar:'42',target:{kind,objectId},...fields});
  assert.equal(request('calendar','42').calendar,'42');
  assert.equal(request('note','7').target.objectId,'7');
  for(const id of ['43','042','0'])assert.throws(()=>request('calendar',id));
  assert.throws(()=>request('note','abc'));
 }
});
test('managed events and bounties reuse native targets without edit payloads',()=>{
 for(const kind of ['event','todo','tour','invoice','calendar','note']){
  const target={kind,objectId:'42'};
  const input={calendar:'42',target,text:'reply',requestId:'10101010-1234-4567-89ab-123456789abc'};
  assert.deepEqual(parse(append.name,input),input);
  for(const extra of [{status:'done'},{owner:'another'},{todoId:'42'},{canEdit:true}])
   assert.throws(()=>parse(append.name,{...input,...extra}));
 }
});
