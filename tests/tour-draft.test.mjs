import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateTourDraft} from '../dist/tourDraft.js';
const fixture=()=>({version:1,status:'unsaved',source:{name:'synthetic.xlsx',kind:'excel'},tour:{code:'TEST',arrival:'2027-01-31',departure:'2027-02-01',timezone:'America/Vancouver',adult:2,child:0,infant:0},days:['2027-01-31','2027-02-01'].map((date,i)=>({day:i+1,date,from:'A',via:null,to:'B',hotel:'H',restaurant:null,vehicle:'V',guide:null,driver:null,bookingNotes:null,sourceReference:'row '+(i+1)})),issues:[]});
test('valid cross-month draft is ready for review without mutation',()=>{
 const d=fixture(),before=structuredClone(d);
 assert.deepEqual(validateTourDraft(d),{valid:true,readyForReview:true,errors:[],warnings:[]});
 assert.deepEqual(d,before);
});
test('reject impossible dates and reversed date ranges',()=>{
 for(const departure of ['2027-02-30','2027-01-30']){
  const d=fixture();d.tour.departure=departure;
  assert.equal(validateTourDraft(d).readyForReview,false);
 }
});
test('reject duplicate days and inconsistent day dates',()=>{
 const d=fixture();d.days[1].day=1;
 const r=validateTourDraft(d);
 assert.equal(r.valid,false);
 assert.ok(r.errors.some(e=>e.message==='Duplicate day'));
 assert.ok(r.errors.some(e=>e.message==='Date does not match day number'));
});
test('reject invalid timezone, out-of-range day and counts',()=>{
 const d=fixture();d.tour.timezone='Invalid/Zone';d.days[1].day=3;
 assert.equal(validateTourDraft(d).valid,false);
 d.tour.adult=-1;
 assert.equal(validateTourDraft(d).valid,false);
});
test('missing values and source issues remain warnings, not invented values',()=>{
 const d=fixture();d.tour.adult=null;d.days.pop();
 d.issues.push({field:'tour.code',message:'Verify code',sourceReference:'row 1'});
 const r=validateTourDraft(d);
 assert.equal(r.readyForReview,true);
 assert.ok(r.warnings.some(w=>w.field==='tour.adult'));
 assert.ok(r.warnings.some(w=>w.field==='days'));
 assert.ok(r.warnings.some(w=>w.message==='Verify code'));
 assert.equal(d.tour.adult,null);
});
test('reject unknown fields and attempts to mark draft saved',()=>{
 for(const patch of [{calendar:'682'},{status:'saved'},{version:2}]){
  assert.equal(validateTourDraft({...fixture(),...patch}).valid,false);
 }
});
