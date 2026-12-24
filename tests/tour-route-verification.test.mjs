import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifyImportedRoutes} from '../dist/tourImportVerification.js';
const expected=()=>({calendar:'1',id:'7',rows:[{day:1,from:'A',to:'B'},{day:2,from:'B',via:'C',to:'D'}]});
test('matching routes verify with normalized empty via',()=>{
 const e=expected(),a=structuredClone(e);a.rows[0].via='';
 const r=verifyImportedRoutes(e,a);assert.equal(r.status,'verified');assert.deepEqual(r.matched,[1,2]);assert.equal(r.retryAutomatically,false);
});
test('partial and absent routes are distinguished',()=>{
 const e=expected();
 for(const [rows,status] of [[e.rows.slice(0,1),'partial'],[[],'not_observed']]){
 const r=verifyImportedRoutes(e,{...e,rows});assert.equal(r.status,status);assert.equal(r.retryAutomatically,false);
 }
});
test('changed and duplicate actual routes conflict',()=>{
 const e=expected();
 for(const rows of [[{...e.rows[0],to:'X'},e.rows[1]],[...e.rows,e.rows[0]]]){
 const r=verifyImportedRoutes(e,{...e,rows});assert.equal(r.status,'conflict');assert.deepEqual(r.conflicts,[1]);
 }
});
test('unavailable read remains unknown',()=>assert.deepEqual(verifyImportedRoutes(expected(),null),{status:'unknown',retryAutomatically:false}));
test('wrong target and duplicate planned days reject',()=>{
 const e=expected();
 for(const patch of [{id:'8'},{calendar:'2'}])assert.throws(()=>verifyImportedRoutes(e,{...e,...patch}));
 assert.throws(()=>verifyImportedRoutes({...e,rows:[e.rows[0],e.rows[0]]},e));
});
test('unrelated existing days do not invalidate planned route verification',()=>{
 const e=expected();
 assert.equal(verifyImportedRoutes(e,{...e,rows:[...e.rows,{day:3,from:'D',to:'E'}]}).status,'verified');
});
