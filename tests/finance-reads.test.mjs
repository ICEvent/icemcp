import test from 'node:test';
import assert from 'node:assert/strict';
import {IDL} from '@icp-sdk/core/candid';
import {readDispatcher,validReadArguments} from '../dist/readDispatcher.js';
import {financeIdls,extraFinanceDefinitions} from '../dist/financeReads.js';
import {createMcpServer} from '../dist/createServer.js';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
const calendar='42',c=42n,invoiceId='INV-1',start=1704067200n,end=1709251200n,feb=1706745600n;
const money=(amount,currency='CAD',decimals=2)=>({amount:BigInt(amount),currency,decimals});
const party={name:'<script>evil()</script>',contact:[],address:{address:'A&<B>',city:'City',province:'BC',country:'CA',postcode:'V0V'},email:'a@example.test',phone:'123'};
const invoice=(over={})=>({id:invoiceId,calendarId:c,invoiceDate:start,dueAt:[],subtotal:[money(900719925474099300n)],tax:[money(500n)],total:[money(900719925474099800n)],lifecycle:{issued:null},paymentStatus:{unpaid:null},note:'<img src=x onerror=evil()>',legacyInvoice:[],planId:[],issuer:party,recipient:party,paymentTerms:[{name:'Wire <x>',address:'A & B'}],items:[{id:1n,description:'Work <b>',quantity:1n,unitPrice:money(900719925474099300n),subtotal:money(900719925474099300n),kind:{service:null}}],adjustment:[],paymentIds:[7n],issuedAt:[],paidAt:[],updatedAt:1n,...over});
const expense=(over={})=>({id:1n,calendarId:c,effectiveAt:feb,code:['ABC'],subtotal:[money(300)],tax:[money(15)],total:[money(315)],lifecycle:{posted:null},paymentStatus:{paid:null},note:'',legacyAccounting:[],planId:[],payer:{},payee:{},paymentMethod:[],updatedAt:1n,...over});
const tax={code:'GST',name:'GST <tag>',jurisdiction:{country:'CA',subdivision:[],locality:[],postalCode:[]},ratePpm:50000n,taxableAmount:money(10000),amount:money(500),registrationNumber:['A<&']};
const payment=(over={})=>({id:7n,calendarId:c,payer:{name:'Customer'},payee:{name:'Business'},amount:money(700),method:{cash:null},source:{invoice:invoiceId},state:{settled:null},effectiveAt:1n,settledAt:[2n],updatedAt:2n,note:'',...over});
const setup=ledger=>{const read=readDispatcher([calendar],{},{},ledger);return (op,args={})=>read('icevent_private_'+op,{calendar,...args});};
const range={start:String(start),end:String(end)};
const report=ledger=>setup(ledger)('finance_report',range);
const fail=()=>assert.fail('unexpected native read');
const details=(r=invoice())=>({getInvoiceV2:async()=>({ok:r}),getInvoiceTaxLines:async()=>({ok:[tax]})});
test('validated scope, parameters, half-open date and native page translation',async()=>{
 const r=setup({findInvoicesV2:async(cal,f,p)=>{assert.deepEqual(cal,[c]);assert.equal(p,3n);assert.deepEqual(f,{planId:[{eventId:7n}],currency:['CAD'],start,end:end-1n,lifecycle:[{issued:null}],paymentStatus:[{partial:null}],search:['Hotel']});return [invoice()]}});
 const list=await r('invoices',{...range,page:'2',planKind:'event',planId:'7',currency:'CAD',lifecycle:'issued',paymentStatus:'partial',query:'Hotel'});
 assert.equal(list[0].id,invoiceId);assert.equal(list[0].issuer,undefined);
 for(const a of [{...range,planId:'7'},{...range,planKind:'event'},{...range,lifecycle:'posted'},{...range,paymentStatus:'secured'},{start:'1',end:'99999999999'},{...range,calendar:'43'},{...range,currency:' CAD'},{...range,foo:'1'}])await assert.rejects(r('invoices',a));
 assert.equal(validReadArguments('icevent_private_invoice',{calendar,invoiceId:' INV '}),true);
});
test('print escapes data, preserves exact stored minor units and tax registration, never invokes mutation',async()=>{
 const read=setup(details());
 const d=await read('invoice_detail',{invoiceId});assert.equal(d.record.issuer.name,party.name);assert.deepEqual(d.taxLines,[tax]);
 const p=await read('invoice_print',{invoiceId});assert.equal(p.mimeType,'text/html');assert.equal(p.readOnly,true);
 assert.ok(p.html.includes('9007199254740998.00'));assert.ok(p.html.includes('&lt;script&gt;evil()&lt;/script&gt;'));
 assert.ok(p.html.includes('A&lt;&amp;'));assert.ok(!p.html.includes('<script>'));assert.ok(!p.html.includes('<img src='));
 assert.ok(p.html.includes('Content-Security-Policy'));
 for(const lifecycle of ['draft','voided']){
  const doc=await setup(details(invoice({lifecycle:{[lifecycle]:null}})))('invoice_print',{invoiceId});
  assert.match(doc.html,lifecycle==='draft'?/DRAFT — not issued/:/VOID — not payable/);
 }
});
test('deny foreign scope, mismatched ID and legacy parent before tax reads; reject changed revision',async()=>{
 for(const row of [invoice({calendarId:43n}),invoice({id:'other'}),invoice({legacyInvoice:[{id:invoiceId,calendar:43n}]})]){
  await assert.rejects(setup({getInvoiceV2:async()=>({ok:row}),getInvoiceTaxLines:fail})('invoice_detail',{invoiceId}));
 }
 let calls=0;
 await assert.rejects(setup({getInvoiceV2:async()=>({ok:invoice({updatedAt:BigInt(++calls)})}),getInvoiceTaxLines:async()=>({ok:[tax]})})('invoice_print',{invoiceId}));
 assert.equal(calls,2);
 await assert.rejects(setup({getExpenseV2:async()=>({ok:expense({calendarId:43n})}),getExpenseTaxLines:fail})('expense_detail',{id:'1'}));
 const d=await setup({getExpenseV2:async()=>({ok:expense()}),getExpenseTaxLines:async()=>({ok:[tax]})})('expense_detail',{id:'1'});assert.deepEqual(d.taxLines,[tax]);
});
test('legacy-only print uses stored amounts with explicit warning; avoids guessing tax lines',async()=>{
 const legacy={id:invoiceId,calendar:c,idate:start,duetime:0n,from:party,to:party,items:[{desc:'Legacy item',quantity:1,price:12.1,itype:{income:null}}],note:'',status:{confirmed:null},discount:0,adjust:0,amount:12.71,cost:12.1,tax:{name:'GST',rate:5,number:'123',amount:.61},paymentterms:[],currency:'CAD'};
 const read=setup({getInvoiceV2:async()=>({ok:invoice({total:[],legacyInvoice:[legacy]})}),getInvoiceTaxLines:fail});
 const p=await read('invoice_print',{invoiceId});assert.equal(p.representation,'legacy');assert.match(p.html,/CAD 12.71/);assert.match(p.html,/Legacy floating-point values as recorded/);
});
test('payments verify parent scope, ID and exact invoice source; reject changed revision or links',async()=>{
 const r=setup({...details(),getPayment:async id=>{assert.equal(id,7n);return {ok:payment()}}});
 assert.deepEqual((await r('invoice_payments',{invoiceId})).payments,[payment()]);
 assert.deepEqual(await r('payment',{id:'7'}),payment());
 for(const p of [payment({calendarId:43n}),payment({id:8n}),payment({source:{invoice:'OTHER'}}),payment({source:{expense:1n}})])
  await assert.rejects(setup({...details(),getPayment:async()=>({ok:p})})('invoice_payments',{invoiceId}));
 await assert.rejects(setup({getInvoiceV2:async()=>({ok:invoice({paymentIds:[7n,7n]})}),getPayment:fail})('invoice_payments',{invoiceId}));
 let n=0;
 await assert.rejects(setup({getInvoiceV2:async()=>({ok:invoice({paymentIds:++n===1?[7n]:[]})}),getPayment:async()=>({ok:payment()})})('invoice_payments',{invoiceId}));
});
test('report sums exact integers by currency, scale and UTC month; excludes draft, void and flags absent amounts',async()=>{
 const inv=[invoice(),invoice({id:'FEB',invoiceDate:feb,total:[money(100)],subtotal:[],tax:[],paymentStatus:{paid:null}}),invoice({id:'USD',total:[money(220,'USD')],subtotal:[],tax:[]}),invoice({id:'SCALE',total:[money(220,'CAD',3)],subtotal:[],tax:[]}),invoice({id:'D',lifecycle:{draft:null}}),invoice({id:'V',lifecycle:{voided:null}}),invoice({id:'L',subtotal:[],tax:[],total:[],legacyInvoice:[{id:'L',calendar:c}]}),invoice({id:'M',subtotal:[],tax:[],total:[]})];
 const seen=[];
 const r=await report({findInvoicesV2:async(cal,f,p)=>{assert.deepEqual(cal,[c]);assert.equal(f.end,end-1n);seen.push(p);return p===1n?inv:[]},findExpensesV2:async(cal,f,p)=>p===1n?[expense()]:[]});
 assert.deepEqual(seen,[1n,2n]);assert.equal(r.status,'scanned_visible_records');
 assert.equal(r.invoices.visibleRecords,8);assert.equal(r.invoices.included,6);assert.equal(r.invoices.excluded.draft,1);assert.equal(r.invoices.excluded.voided,1);assert.equal(r.invoices.excluded.legacyOnly,1);assert.equal(r.invoices.excluded.missingTotal,1);assert.equal(r.invoices.canonicalTotalsComplete,false);
 const total=r.invoices.periodTotal.amounts;assert.equal(total.find(x=>x.currency==='CAD'&&x.decimals===2).total,'900719925474099900');assert.equal(total.find(x=>x.currency==='CAD'&&x.decimals===3).total,'220');assert.equal(total.find(x=>x.currency==='USD').total,'220');
 assert.deepEqual(r.invoices.months.map(x=>x.period),['2024-01','2024-02']);assert.equal(r.expenses.months[0].amounts[0].total,'315');assert.equal(r.invoices.paymentStatuses.paid,1);
});
test('reports reject foreign, out-of-range, duplicate IDs and return no partial totals on page cap',async()=>{
 for(const rows of [[invoice({calendarId:43n})],[invoice({invoiceDate:end})],[invoice(),invoice()]]){
  await assert.rejects(report({findInvoicesV2:async()=>rows,findExpensesV2:async()=>[]}));
 }
 await assert.rejects(report({findInvoicesV2:async()=>[invoice()],findExpensesV2:async()=>[]}));
 const r=await report({findInvoicesV2:async(_,__,p)=>[invoice({id:String(p)})],findExpensesV2:async()=>[]});
 assert.equal(r.status,'incomplete');assert.equal(r.invoices,undefined);assert.equal(r.expenses,undefined);
});
test('native payment width projection removes sensitive identity and account fields',()=>{
 const type=financeIdls(IDL).getPayment.retTypes[0];
 const party=IDL.Record({name:IDL.Text,account:IDL.Opt(IDL.Text),principal:IDL.Opt(IDL.Principal)});
 const p=payment();
 const native=IDL.Variant({ok:IDL.Record({id:IDL.Nat,calendarId:IDL.Nat,payer:party,payee:party,amount:IDL.Record({amount:IDL.Nat,decimals:IDL.Nat8,currency:IDL.Text}),method:IDL.Variant({cash:IDL.Null,creditcard:IDL.Null,cheque:IDL.Null,etransfer:IDL.Null,crypto:IDL.Null}),source:IDL.Variant({invoice:IDL.Text,expense:IDL.Nat,voucher:IDL.Nat,reservation:IDL.Nat,requirement:IDL.Nat,other:IDL.Text}),state:IDL.Variant({pending:IDL.Null,secured:IDL.Null,settled:IDL.Null,failed:IDL.Null,reversed:IDL.Null,refunded:IDL.Null}),effectiveAt:IDL.Int,settledAt:IDL.Opt(IDL.Int),updatedAt:IDL.Int,note:IDL.Text,reference:IDL.Opt(IDL.Text)}),err:IDL.Text});
 const bytes=IDL.encode([native],[{ok:{...p,payer:{name:'Customer',account:['sensitive'],principal:[]},payee:{name:'Business',account:[],principal:[]},reference:['private']}}]);
 assert.deepEqual(IDL.decode([type],bytes)[0].ok,p);
});
test('new finance tools appear only on ICEAuth remote private MCP, not public or legacy',async()=>{
 const names=extraFinanceDefinitions.map(t=>'icevent_private_'+t[0]);
 for(const [publicOnly,remote] of [[true,true],[false,false],[false,true]]){
  const reader=Object.assign(async()=>({success:true}),remote?{remoteReadOnly:true}:{});
  const server=createMcpServer(publicOnly,reader),client=new Client({name:'finance-test',version:'1'}),[a,b]=InMemoryTransport.createLinkedPair();
  try{await server.connect(a);await client.connect(b);
   const listed=(await client.listTools()).tools.map(t=>t.name);
   for(const name of names)assert.equal(listed.includes(name),!publicOnly&&remote);
   const call=await client.callTool({name:'icevent_private_invoice_print',arguments:{calendar,invoiceId}});
   assert.equal(!!call.isError,publicOnly||!remote);
  }finally{await client.close();await server.close();}
 }
});

const reviewArgs={...range,kind:'receivable',asOf:String(feb),horizonDays:'7'};
const review=(ledger,args={})=>setup(ledger)('finance_followup_review',{...reviewArgs,...args});
const reviewLedger=(rows,payments=[])=>({
 findInvoicesV2:async(cal,f,p)=>{assert.deepEqual(cal,[c]);assert.deepEqual(f.lifecycle,[{issued:null}]);return p===1n?rows:[]},
 getInvoiceV2:async id=>({ok:rows.find(r=>r.id===id)}),
 getPayment:async id=>({ok:payments.find(p=>p.id===id)})
});
test('finance follow-up uses exact settled minor units, UTC deadline and bounded continuation',async()=>{
 const rows=[
  invoice({paymentStatus:{partial:null},dueAt:[feb-1n],total:[money(900719925474099800n)]}),
  invoice({id:'B',paymentIds:[],total:[money(100)],dueAt:[feb+7n*86400n]}),
  invoice({id:'C',paymentIds:[],dueAt:[]}),
  invoice({id:'D',paymentIds:[],dueAt:[feb+8n*86400n]}),
 ];
 const ledger=reviewLedger(rows,[payment()]);
 const r=await review(ledger);
 assert.equal(r.items[0].selection,'overdue');assert.equal(r.items[0].revision,1n);assert.equal(r.items[0].outstanding.amount,900719925474099100n);
 assert.equal(r.items[1].selection,'due_soon');assert.equal(r.items[2].selection,'due_date_unknown');
 assert.equal(r.nextPage,'0');assert.equal(r.nextOffset,'3');assert.equal(r.tasksPersisted,false);
 const next=await review(ledger,{offset:r.nextOffset});
 assert.equal(next.items[0].selection,'not_due');assert.equal(next.nextPage,'1');assert.equal(next.nextOffset,'0');
 const empty=await review(ledger,{page:'1'});assert.equal(empty.nextPage,null);
});
test('finance follow-up refuses unknown or inconsistent balances and scope, ignores pending in settled sum',async()=>{
 const row=invoice({dueAt:[feb-1n],total:[money(1000)],paymentStatus:{partial:null},paymentIds:[7n,8n]});
 const good=payment(),pending=payment({id:8n,state:{pending:null},amount:money(300)});
 const r=await review(reviewLedger([row],[good,pending]));
 assert.equal(r.items[0].outstanding.amount,300n);
 assert.ok(r.items[0].findings.includes('verify_pending_or_secured_payment_before_contact'));
 for(const p of [payment({calendarId:43n}),payment({source:{expense:1n}}),payment({amount:money(700,'USD')}),payment({amount:money(1000)})]){
  const result=await review(reviewLedger([row],[p,pending]));assert.equal(result.items[0].outstanding,null);assert.equal(result.items[0].selection,'unavailable');
 }
 for(const r of [invoice({paymentIds:[7n,7n]}),invoice({legacyInvoice:[{}]}),invoice({total:[]}),invoice({paymentIds:Array.from({length:11},(_,i)=>BigInt(i+1))})]){
  const result=await review({...reviewLedger([r]),getPayment:fail});assert.equal(result.items[0].outstanding,null);assert.equal(result.items[0].selection,'unknown_balance');
 }
 let n=0;
 const changed=await review({...reviewLedger([row],[good,pending]),getInvoiceV2:async()=>({ok:{...row,updatedAt:BigInt(++n)}})});
 assert.equal(changed.items[0].selection,'unavailable');
 await assert.rejects(review(reviewLedger([invoice({calendarId:43n})])));
 await assert.rejects(review(reviewLedger([row,row])));
 for(const args of [{kind:'other'},{horizonDays:'8'},{offset:'20'},{asOf:'0'},{asOf:'253402300799'},{calendar:'43'},{foo:'1'}])await assert.rejects(review({},args));
});
test('payable review never treats expense effective date or total as due date or payable balance',async()=>{
 const rows=[expense({paymentStatus:{unpaid:null}}),expense({id:2n,paymentStatus:{secured:null}}),expense({id:3n,paymentStatus:{refunded:null}})];
 const r=await review({
  findExpensesV2:async(cal,f)=>{assert.deepEqual(cal,[c]);assert.deepEqual(f.lifecycle,[{posted:null}]);return rows},
  getExpenseV2:async id=>({ok:rows.find(x=>x.id===id)})
 },{kind:'payable',horizonDays:'30'});
 assert.deepEqual(r.items.map(x=>x.findings[0]),['verify_unpaid_expense_and_due_date','verify_secured_expense_payment','reconcile_expense_refund']);
 assert.ok(r.items.every(x=>x.outstanding===null&&x.dueAt===null&&x.recordedTotal.amount===315n&&x.revision===1n));
});
