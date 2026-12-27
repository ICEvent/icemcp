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
