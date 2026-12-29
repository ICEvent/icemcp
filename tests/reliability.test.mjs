import test from 'node:test';
import assert from 'node:assert/strict';
import {lookupBusiness} from '../dist/businessAccess.js';
import {iceauthReader} from '../dist/iceauthReader.js';
import {financeArguments,financeTools} from '../dist/financeWrites.js';
const config={issuer:'https://example.org',key:'A'.repeat(43),token:'test',resources:['calendar:42']};
for(const kind of ['assignee','subtask'])test('direct '+kind+' permission is visible independently of task management',async()=>{
 const assigned=kind==='assignee';
 const status={oauthScopes:['icevent.read','icevent.todo.'+kind+'.write'],independentPermission:null,accessExpiresAt:new Date().toISOString(),reauthorizeBy:new Date().toISOString(),refreshIssued:false,renewalWindowOpen:false,calendarIds:['42'],readVersion:7,calendar:{id:'42',role:'viewer',read:true,todoManagement:'not_granted',eventManagement:'not_granted',assignedProgress:assigned?'allowed':'not_granted',subtaskCreation:assigned?'not_granted':'allowed'}};
 const reader=iceauthReader({...config,allowTodoWrite:assigned,allowSubTodoWrite:!assigned,todoWriteCalendar:'42',subTodoCalendar:'42',fetcher:async()=>Response.json({status})});
 const info=await reader.authorizationStatus({calendar:'42'});
 assert.equal(info.canUpdateAssignedStatus,assigned);assert.equal(info.canCreateSubtask,!assigned);assert.equal(info.canManageTodos,false);
});
test('explicit absence of consent differs from an unavailable service and expired budget',async()=>{
 const lookup=fn=>lookupBusiness(config.issuer,config.key,config.token,fn,true);
 assert.equal(await lookup(async()=>Response.json({approval:null})),undefined);
 await assert.rejects(lookup(async()=>new Response('',{status:503})),/AUTH_UNAVAILABLE/);
 await assert.rejects(lookup(async()=>Response.json({approval:{}})),/AUTH_UNAVAILABLE/);
 let calls=0;
 const reader=iceauthReader({...config,deadline:Date.now()-1,fetcher:()=>{calls++}});
 await assert.rejects(reader.authorizationStatus({}),/AUTH_UNAVAILABLE/);assert.equal(calls,0);
});
test('financial status uses only calendar and original request ID',()=>{
 const name='icevent_private_finance_operation_status';
 const args={calendar:'42',requestId:crypto.randomUUID()};
 assert.equal(financeTools.find(t=>t.name===name).annotations.readOnlyHint,true);
 assert.deepEqual(financeArguments(name,args),args);
 assert.throws(()=>financeArguments(name,{...args,amount:1}));
});
