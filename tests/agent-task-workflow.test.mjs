import test from 'node:test';
import assert from 'node:assert/strict';
import {projectAssignedTodo} from '../dist/assignedTodo.js';
import {taskArguments} from '../dist/taskTools.js';
const row={id:1n,calendar:682n,parent:0n,todo:'Task',description:'',status:{progress:null},ttype:{task:null},duedate:1798473900n,donetime:1798473900665092505n,assignee:'operator',ispublic:false,priority:{high:null}};
test('assigned task exposes ISO dates without treating progress as completion',()=>{
 const p=projectAssignedTodo(row,'682','operator');
 assert.equal(p.dueAtIso,new Date(1798473900000).toISOString());
 assert.equal(p.completedAtIso,null);
 assert.equal(p.completedAt,String(row.donetime));
 const done=projectAssignedTodo({...row,status:{done:null},duedate:0n},'682','operator');
 assert.equal(done.dueAtIso,null);
 assert.equal(done.completedAtIso,new Date(1798473900665).toISOString());
});
test('assigned task completion requires progress and a note',()=>{
 const name='icevent_private_change_todo_status';
 const input={calendar:'682',id:'1',requestId:'12345678-1234-4234-8234-123456789abc',confirmed:true,expectedTitle:'Task',expectedStatus:'progress',status:'done',assigned:true,completionNote:'Verified'};
 assert.equal(taskArguments(name,input).status,'done');
 assert.throws(()=>taskArguments(name,{...input,expectedStatus:'new'}));
 assert.throws(()=>taskArguments(name,{...input,completionNote:undefined}));
});
