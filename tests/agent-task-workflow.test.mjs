import test from 'node:test';
import assert from 'node:assert/strict';
import {projectAssignedTodo,presentTodoRead} from '../dist/assignedTodo.js';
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

test('legacy headers are rendered only in task display fields',()=>{
 const stamp='+1_798_473_900_665_092_505';
 const description='ID '+stamp+'\n\n[Assignee progress | abc-123 | '+stamp+' | in progress]\nNote';
 const row={description,revision:'same',duedate:'0',donetime:'1798473900665092505',status:{progress:null}};
 const [task]=presentTodoRead('icevent_private_calendar_todos',[row]);
 assert.equal(task.description,description);
 assert.equal(task.displayDescription,description.replace('| '+stamp,'| 2026-12-28T16:05:00.665Z'));
 assert.equal(task.revision,'same');
 assert.equal(task.completedAtIso,null);
 assert.equal(task.dueAtIso,null);
 assert.equal(presentTodoRead('icevent_private_note',row),row);
});
