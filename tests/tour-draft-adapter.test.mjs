import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareTourCreate,prepareTourRoutes,prepareTourEdit} from '../dist/tourDraftAdapter.js';
const fixture=()=>({version:1,status:'unsaved',source:{name:'synthetic.xlsx',kind:'excel'},tour:{code:'TEST',arrival:'2027-05-10',departure:'2027-05-11',timezone:'America/Vancouver',adult:2,child:0,infant:0},days:['2027-05-10','2027-05-11'].map((date,i)=>({day:i+1,date,from:'A',via:null,to:'B',hotel:'H',restaurant:'R',vehicle:'V',guide:'G',driver:'D',bookingNotes:'Pending',sourceReference:'row '+(i+1)})),issues:[]});
const sec=s=>String(Date.parse(s)/1000);
const options={calendar:'1',arrive:sec('2027-05-11T03:00:00Z'),departure:sec('2027-05-12T02:00:00Z')};
test('create maps confirmed local dates across UTC midnight',()=>{
 const d=fixture(),r=prepareTourCreate(d,options);
 assert.equal(r.status,'unsaved');
 assert.equal(r.args.draft.operation,'create');
 assert.deepEqual(r.args.draft.values,{code:'TEST',arrive:options.arrive,departure:options.departure,tz:'America/Vancouver',days:'2',adult:'2',child:'0',infant:'0'});
 assert.equal(r.requiresConfirmation,true);
 assert.deepEqual(r.retainedDraft,d);
});
test('reject confirmed times outside source local dates',()=>{
 assert.throws(()=>prepareTourCreate(fixture(),{...options,arrive:sec('2027-05-10T00:00:00Z')}));
});
test('unknown passenger count is not converted to zero',()=>{
 const d=fixture();d.tour.child=null;
 assert.throws(()=>prepareTourCreate(d,options));
});
test('route mapping retains all deferred operational details independently',()=>{
 const d=fixture(),r=prepareTourRoutes(d,{calendar:'1',id:'7'});
 assert.equal(r.args.draft.operation,'import');
 assert.equal(r.args.draft.id,'7');
 assert.deepEqual(r.args.draft.routes.map(({day,from,to})=>({day,from,to})),[{day:1,from:'A',to:'B'},{day:2,from:'A',to:'B'}]);
 assert.ok(r.deferredFields.includes('hotel'));
 assert.deepEqual(r.retainedDraft,d);
 r.retainedDraft.days[0].hotel='changed';
 assert.equal(d.days[0].hotel,'H');
});
test('reject missing route endpoints and empty routes',()=>{
 const d=fixture();d.days[0].from=null;
 assert.throws(()=>prepareTourRoutes(d,{calendar:'1',id:'7'}));
 d.days=[];
 assert.throws(()=>prepareTourRoutes(d,{calendar:'1',id:'7'}));
});
test('reject invalid drafts and injected options',()=>{
 const d=fixture();d.status='saved';
 assert.throws(()=>prepareTourCreate(d,options));
 assert.throws(()=>prepareTourCreate(fixture(),{...options,approved:true}));
 assert.throws(()=>prepareTourRoutes(fixture(),{calendar:'0',id:'7'}));
});

const editOptions=()=>({...options,id:'7',current:{calendar:'1',id:'7',code:'TEST',arrive:options.arrive,departure:options.departure,tz:'America/Vancouver',days:'2',adult:'1',child:'0',infant:'0'},fields:['adult']});
test('edit includes only selected changed fields and retains snapshot',()=>{
 const o=editOptions(),r=prepareTourEdit(fixture(),o);
 assert.deepEqual(r.args.draft,{operation:'edit',id:'7',values:{adult:'2'}});
 assert.equal(r.requiresFreshRead,true);
 assert.deepEqual(r.reviewedSnapshot,o.current);
 o.current.adult='9';
 assert.equal(r.reviewedSnapshot.adult,'1');
});
test('edit rejects mismatched target calendar or id',()=>{
 for(const patch of [{calendar:'2'},{id:'8'}]){
  const o=editOptions();Object.assign(o.current,patch);
  assert.throws(()=>prepareTourEdit(fixture(),o));
 }
});
test('edit rejects no-op selection and timezone changes',()=>{
 const o=editOptions();
 assert.throws(()=>prepareTourEdit(fixture(),{...o,fields:['code']}));
 o.current.tz='UTC';
 assert.throws(()=>prepareTourEdit(fixture(),o));
});
test('edit requires coherent date and day changes',()=>{
 const o=editOptions();o.current.departure=sec('2027-05-13T02:00:00Z');o.current.days='3';
 assert.throws(()=>prepareTourEdit(fixture(),o));
 o.fields=['departure','days'];
 assert.deepEqual(prepareTourEdit(fixture(),o).args.draft.values,{departure:options.departure,days:'2'});
});
