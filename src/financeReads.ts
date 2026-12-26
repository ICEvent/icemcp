// Ledger V2 read-only projections and deterministic report/print helpers.
// Source: bytesun/icevent_assets, src/frontend/src/api/ledger/v2.js (df0bda435094969ca14f9c53326f095e43d0a92d).
import type { IDL } from "@icp-sdk/core/candid";

export const financeOperations = ["invoices","invoice","expenses","expense","invoice_detail","invoice_print","expense_detail","invoice_payments","payment","finance_report","finance_followup_review"] as const;
export const extraFinanceDefinitions = [
  ["invoice_detail","Read one authorized invoice with issuer, recipient, items, recorded totals and tax lines. Read-only.","invoiceId",""],
  ["invoice_print","Render the authorized invoice as an escaped, self-contained printable HTML document; no sending, issue, payment or mutation. Draft/void marked.","invoiceId",""],
  ["expense_detail","Read one authorized expense with parties, recorded amounts and tax lines. Read-only.","id",""],
  ["invoice_payments","Read linked payment history for a checked invoice, with source, state and recorded money; never record or settle a payment.","invoiceId",""],
  ["payment","Read one authorized Ledger V2 payment by ID; no account, principal or settlement-reference data.","id",""],
  ["finance_report","Monthly and period totals for issued invoices and posted expenses, half-open UTC Unix-second interval (max 366 days). Exact minor-unit totals grouped by currency and scale. Not profit, cash flow or outstanding balance.","start end",""],
  ["finance_followup_review","Read-only receivable or payable follow-up review. Scan invoiceDate/effectiveAt in [start,end), UTC Unix seconds. asOf is the due-date comparison time, not a historical balance. horizonDays 7 or 30. Pass nextPage/nextOffset to continue. Suggestions only, no saved Todo. Expense due dates and outstanding amounts are unknown.","kind start end asOf horizonDays","page offset"],
];
const REVIEW_BATCH=3;
const REVIEW_NATIVE_PAGE=20; // Ledger master default_page_size
const REVIEW_PAYMENT_CAP=10;
const invoiceLifecycle=["draft","issued","voided"],expenseLifecycle=["draft","posted","voided"];
const invoiceStatus=["unpaid","partial","paid","overpaid","refunded"],expenseStatus=["unpaid","secured","paid","refunded"];
const paymentState=["pending","secured","settled","failed","reversed","refunded"];
const MAX_DATE=253402300799n; // last Unix second in year 9999
const MAX_REPORT_PAGES=10; // bounded update calls per family; fail/return no totals if cap reached
const MAX_REPORT_ROWS=3000;
const MAX_LINKED_PAYMENTS=30;
const MAX_ITEMS=300;
const MAX_OUTPUT_BYTES=180_000;
const bad=()=>{throw Error("Unavailable");};
export const financeTextFields=new Set(["invoiceId","query","currency","lifecycle","paymentStatus","code","payeeCode","planKind"]);
export function financeFieldPattern(operation:string,key:string):string|undefined {
  if(operation==="finance_followup_review"&&key==="kind")return "^(receivable|payable)$";
  if(operation==="finance_followup_review"&&key==="horizonDays")return "^(7|30)$";
  if(key==="currency")return "^[^\\u0000-\\u0020\\u007f]{1,16}$";
  if(key==="code"||key==="payeeCode")return "^[^\\u0000-\\u001f\\u007f]{1,128}$";
  if(key==="planKind")return "^(event|todo)$";
  if(key==="lifecycle")return "^("+((operation==="invoices"?invoiceLifecycle:expenseLifecycle).join("|"))+")$";
  if(key==="paymentStatus")return "^("+((operation==="invoices"?invoiceStatus:expenseStatus).join("|"))+")$";
}
export function validateFinanceInput(operation:string,a:Record<string,unknown>) {
  if(!financeOperations.includes(operation as any))return true;
  for(const key of ["currency","code","payeeCode","invoiceId","query"]){
    const value=a[key];
    if(value!==undefined&&(typeof value!=="string"||!value.trim()||(key!=="invoiceId"&&value!==value.trim())||/[\u0000-\u001f\u007f]/u.test(value)))return false;
  }
  if((a.planId===undefined)!==(a.planKind===undefined)||a.planId==="0")return false;
  if(a.start!==undefined&&a.end!==undefined&&(BigInt(a.start as string)>MAX_DATE||BigInt(a.end as string)>MAX_DATE+1n))return false;
  if(operation==="finance_followup_review"){
    const asOf=BigInt(a.asOf as string);
    if(asOf<=0n||asOf+BigInt(a.horizonDays as string)*86400n>MAX_DATE||BigInt((a.offset??"0") as string)>=BigInt(REVIEW_NATIVE_PAGE))return false;
  }
  return true;
}
export function financeIdls(I:typeof IDL,linkedProjection=false) {
  const n=I.Nat,t=I.Text,opt=I.Opt(n), variant=(keys:string[])=>I.Variant(Object.fromEntries(keys.map(k=>[k,I.Null])));
  const money=I.Record({amount:n,decimals:I.Nat8,currency:t});
  const plan=I.Variant({eventId:n,todoId:n});
  const address=I.Record({postcode:t,country:t,province:t,city:t,address:t});
  // Omit wallets, account/principal identifiers, and settlement references from read projections.
  const contact=I.Record({name:t,contact:I.Opt(t),email:t,phone:t,address});
  const term=I.Record({name:t,address:t});
  const taxLine=I.Record({code:t,name:t,jurisdiction:I.Record({country:t,subdivision:I.Opt(t),locality:I.Opt(t),postalCode:I.Opt(t)}),ratePpm:n,taxableAmount:money,amount:money,registrationNumber:I.Opt(t)});
  const item=I.Record({id:n,description:t,quantity:n,unitPrice:money,subtotal:money,kind:I.Variant({service:I.Null,product:I.Null,fee:I.Null,discount:I.Null,custom:t})});
  const legacyTax=I.Record({name:t,rate:I.Float64,number:t,amount:I.Float64});
  const legacySummary=I.Record({id:t,calendar:n,amount:I.Float64,cost:I.Float64,currency:t,tax:I.Record({amount:I.Float64})});
  const legacy=I.Record({id:t,calendar:n,idate:n,duetime:n,from:contact,to:contact,items:I.Vec(I.Record({desc:t,quantity:I.Nat32,price:I.Float64,itype:variant(["income","cost"])})),note:t,status:variant(["new","paid","confirmed","canceled"]),discount:I.Float64,adjust:I.Float64,amount:I.Float64,cost:I.Float64,tax:legacyTax,paymentterms:I.Vec(term),currency:t});
  const invoiceFields={id:t,calendarId:n,invoiceDate:n,dueAt:opt,subtotal:I.Opt(money),tax:I.Opt(money),total:I.Opt(money),lifecycle:variant(invoiceLifecycle),paymentStatus:variant(invoiceStatus),note:t};
  const invoiceSummary=I.Record({...invoiceFields,legacyInvoice:I.Opt(legacySummary),...(linkedProjection?{planId:I.Opt(plan)}:{})});
  const invoiceDetail=I.Record({...invoiceFields,planId:I.Opt(plan),issuer:contact,recipient:contact,paymentTerms:I.Vec(term),items:I.Vec(item),adjustment:I.Opt(I.Variant({add:money,subtract:money})),paymentIds:I.Vec(n),issuedAt:I.Opt(I.Int),paidAt:I.Opt(I.Int),updatedAt:I.Int,legacyInvoice:I.Opt(legacy)});
  const expenseLegacy=I.Record({amount:I.Float64,tax:I.Float64,total:I.Float64});
  const expenseFields={id:n,calendarId:n,effectiveAt:n,code:I.Opt(t),subtotal:I.Opt(money),tax:I.Opt(money),total:I.Opt(money),lifecycle:variant(expenseLifecycle),paymentStatus:variant(expenseStatus),note:t,legacyAccounting:I.Opt(expenseLegacy)};
  const expenseSummary=I.Record({...expenseFields,...(linkedProjection?{planId:I.Opt(plan)}:{})});
  const expenseContact=I.Record({code:t,name:t,contact:t,phone:t,email:t,address:t,city:t,province:t,country:t,postcode:t});
  const method=variant(["cash","creditcard","cheque","etransfer","crypto"]);
  const expenseDetail=I.Record({...expenseFields,planId:I.Opt(plan),payer:expenseContact,payee:expenseContact,paymentMethod:I.Opt(method),updatedAt:I.Int});
  const source=I.Variant({invoice:t,expense:n,voucher:n,reservation:n,requirement:n,other:t});
  const payment=I.Record({id:n,calendarId:n,payer:I.Record({name:t}),payee:I.Record({name:t}),amount:money,method,source,state:variant(paymentState),effectiveAt:I.Int,settledAt:I.Opt(I.Int),updatedAt:I.Int,note:t});
  const filter=(extra:Record<string,IDL.Type>)=>I.Record({planId:I.Opt(plan),currency:I.Opt(t),start:n,end:n,...extra});
  const result=(ok:IDL.Type)=>I.Variant({ok,err:t});
  const read=(args:[IDL.Type,...IDL.Type[]],res:IDL.Type)=>I.Func(args,[res],[]);
  return {
    findInvoicesV2:read([opt,filter({lifecycle:I.Opt(variant(invoiceLifecycle)),paymentStatus:I.Opt(variant(invoiceStatus)),search:I.Opt(t)}),n],I.Vec(invoiceSummary)),
    getInvoiceV2:read([t],result(invoiceDetail)),
    getInvoiceTaxLines:read([t],result(I.Vec(taxLine))),
    findExpensesV2:read([opt,filter({code:I.Opt(t),payeeCode:I.Opt(t),lifecycle:I.Opt(variant(expenseLifecycle)),paymentStatus:I.Opt(variant(expenseStatus))}),n],I.Vec(expenseSummary)),
    getExpenseV2:read([n],result(expenseDetail)),
    getExpenseTaxLines:read([n],result(I.Vec(taxLine))),
    getPayment:read([n],result(payment)),
  };
}

type Actor=Record<string,(...args:any[])=>Promise<any>>;
function check(row:any,calendar:bigint,id?:string|bigint) {
  if(!row||row.calendarId!==calendar||(id!==undefined&&row.id!==id))bad();
  return row;
}
function ok(value:any) { if(!value||!Object.hasOwn(value,"ok")||Object.hasOwn(value,"err"))bad();return value.ok; }
function opt(value:any) { if(!Array.isArray(value)||value.length>1)bad();return value[0]??null; }
function status(value:any,allowed:string[]) {
  if(!value||typeof value!=="object"||Object.keys(value).length!==1||!allowed.includes(Object.keys(value)[0])||value[Object.keys(value)[0]]!==null)bad();
  return Object.keys(value)[0];
}
function money(value:any):{amount:bigint;decimals:number;currency:string} {
  if(!value||typeof value.amount!=="bigint"||value.amount<0n||!Number.isInteger(value.decimals)||value.decimals<0||value.decimals>30||typeof value.currency!=="string"||!/^[^\u0000-\u0020\u007f]{1,16}$/u.test(value.currency))bad();
  return {amount:value.amount,decimals:value.decimals,currency:value.currency};
}
const optionalMoney=(v:any)=>{const m=opt(v);return m===null?null:money(m);};
const formatMoney=(value:any)=>{const m=money(value),str=m.amount.toString().padStart(m.decimals+1,"0");return m.currency+" "+(m.decimals?str.slice(0,-m.decimals)+"."+str.slice(-m.decimals):str);};
function checkSize<T>(data:T):T {
  if(Buffer.byteLength(JSON.stringify(data,(_,v)=>typeof v==="bigint"?v.toString():v),"utf8")>MAX_OUTPUT_BYTES)bad();
  return data;
}
const scalar=(s:any)=>typeof s==="string"||typeof s==="number"||typeof s==="bigint"?String(s):"";
function escape(value:any) {return scalar(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));}
function utcDate(value:any) {
  if(typeof value!=="bigint"||value<0n||value>MAX_DATE)bad();
  return new Date(Number(value)*1000).toISOString().slice(0,10);
}
function fieldKeys(row:any,keys:string[]) {return Object.fromEntries(keys.filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]));}
const invKeys=["id","calendarId","invoiceDate","dueAt","subtotal","tax","total","lifecycle","paymentStatus","note","legacyInvoice"];
const expKeys=["id","calendarId","effectiveAt","code","subtotal","tax","total","lifecycle","paymentStatus","note","legacyAccounting"];
function summary(row:any,kind:"invoice"|"expense") {
  const result=fieldKeys(row,kind==="invoice"?invKeys:expKeys);
  if(kind==="invoice"&&Array.isArray(result.legacyInvoice))result.legacyInvoice=result.legacyInvoice.map((l:any)=>{if(l.id!==row.id||l.calendar!==row.calendarId)bad();return {...fieldKeys(l,["amount","cost","currency"]),...(l.tax?{tax:fieldKeys(l.tax,["amount"])}:{})};});
  return result;
}
function filterFor(a:Record<string,string>,kind:"invoice"|"expense") {
  const value=(key:string)=>a[key]===undefined?[]:[a[key]];
  const tag=(key:string)=>a[key]===undefined?[]:[{[a[key]]:null}];
  return {
    planId:a.planId===undefined?[]:[{[a.planKind==="event"?"eventId":"todoId"]:BigInt(a.planId)}],
    currency:value("currency"),start:BigInt(a.start),end:BigInt(a.end)-1n,
    lifecycle:tag("lifecycle"),paymentStatus:tag("paymentStatus"),
    ...(kind==="invoice"?{search:value("query")}:{code:value("code"),payeeCode:value("payeeCode")})
  };
}
function scopedRows(rows:any,calendar:bigint,kind:"invoice"|"expense",start:bigint,end:bigint) {
  if(!Array.isArray(rows)||rows.length>MAX_REPORT_ROWS)bad();
  const seen=new Set<string>();
  return rows.map((r:any)=>{
    check(r,calendar);
    if(kind==="invoice"?(typeof r.id!=="string"||!r.id):(typeof r.id!=="bigint"||r.id<=0n))bad();
    const date=kind==="invoice"?r.invoiceDate:r.effectiveAt;
    if(typeof date!=="bigint"||date<start||date>=end)bad();
    const key=String(r.id);if(seen.has(key))bad();seen.add(key);
    return r;
  });
}
async function loadPages(fetch:(page:bigint)=>Promise<any>,calendar:bigint,kind:"invoice"|"expense",start:bigint,end:bigint) {
  const seen=new Set<string>(), all:any[]=[];
  for(let p=1;p<=MAX_REPORT_PAGES;p++){
    const rows=scopedRows(await fetch(BigInt(p)),calendar,kind,start,end);
    if(!rows.length)return all;
    for(const row of rows){const key=String(row.id);if(seen.has(key)||all.length>=MAX_REPORT_ROWS)bad();seen.add(key);all.push(row);}
  }
  return null; // cap hit; do not compute partial totals
}
type Totals={currency:string;decimals:number;subtotal:bigint;tax:bigint;total:bigint;subtotalRecords:number;taxRecords:number;totalRecords:number};
function amounts(rows:any[],kind:"invoice"|"expense") {
  const lifecycle=kind==="invoice"?invoiceLifecycle:expenseLifecycle,expected=kind==="invoice"?"issued":"posted";
  const allowedStatus=kind==="invoice"?invoiceStatus:expenseStatus;
  const byPeriod=new Map<string,any>(), byState:Record<string,number>=Object.fromEntries(allowedStatus.map(x=>[x,0]));
  const excluded={draft:0,voided:0,legacyOnly:0,missingTotal:0,missingSubtotal:0,missingTax:0};
  let included=0;
  function group(period:string) {
    if(!byPeriod.has(period))byPeriod.set(period,{period,records:0,groups:new Map<string,Totals>(),excluded:{legacyOnly:0,missingTotal:0,missingSubtotal:0,missingTax:0}});
    return byPeriod.get(period);
  }
  group("total");
  for(const row of rows){
    const state=status(row.lifecycle,lifecycle);
    if(state!==expected){excluded[state as "draft"|"voided"]++;continue;}
    included++;
    byState[status(row.paymentStatus,allowedStatus)]++;
    const month=utcDate(kind==="invoice"?row.invoiceDate:row.effectiveAt).slice(0,7);
    const parts={subtotal:optionalMoney(row.subtotal),tax:optionalMoney(row.tax),total:optionalMoney(row.total)};
    const snapshot=opt(kind==="invoice"?row.legacyInvoice:row.legacyAccounting);
    if(kind==="invoice"&&snapshot&&(snapshot.id!==row.id||snapshot.calendar!==row.calendarId))bad();
    const legacy=!!snapshot;
    // Legacy-only amounts stay separate and are not included in canonical totals.
    const missing=parts.total===null;
    for(const [key,flag] of [["legacyOnly",missing&&legacy],["missingTotal",missing&&!legacy],["missingSubtotal",parts.subtotal===null],["missingTax",parts.tax===null]] as const)if(flag)excluded[key]++;
    for(const period of ["total",month]){
      const b=group(period);b.records++;
      for(const [key,flag] of [["legacyOnly",missing&&legacy],["missingTotal",missing&&!legacy],["missingSubtotal",parts.subtotal===null],["missingTax",parts.tax===null]] as const)if(flag)b.excluded[key]++;
      for(const field of ["subtotal","tax","total"] as const){
        const m=parts[field];if(!m)continue;
        const key=JSON.stringify([m.currency,m.decimals]);
        let g=b.groups.get(key);
        if(!g){g={currency:m.currency,decimals:m.decimals,subtotal:0n,tax:0n,total:0n,subtotalRecords:0,taxRecords:0,totalRecords:0};b.groups.set(key,g);}
        g[field]+=m.amount;g[field+"Records"]++;
      }
    }
  }
  const output=(b:any)=>({period:b.period,records:b.records,excluded:b.excluded,amounts:[...b.groups.values()].sort((a:any,b:any)=>a.currency.localeCompare(b.currency)||a.decimals-b.decimals).map((x:Totals)=>({currency:x.currency,decimals:x.decimals,subtotal:x.subtotalRecords?x.subtotal.toString():null,tax:x.taxRecords?x.tax.toString():null,total:x.totalRecords?x.total.toString():null,subtotalRecords:x.subtotalRecords,taxRecords:x.taxRecords,totalRecords:x.totalRecords}))});
  return {visibleRecords:rows.length,included,excluded,canonicalTotalsComplete:excluded.legacyOnly===0&&excluded.missingTotal===0,paymentStatuses:byState,periodTotal:output(byPeriod.get("total")),months:[...byPeriod.values()].filter(b=>b.period!=="total").sort((a,b)=>a.period.localeCompare(b.period)).map(output)};
}
function sameRevision(a:any,b:any){
  if(typeof a.updatedAt!=="bigint"||a.updatedAt!==b.updatedAt||a.id!==b.id||a.calendarId!==b.calendarId)bad();
}
async function getCheckedTaxDetail(ledger:Actor,kind:"invoice"|"expense",calendar:bigint,id:string|bigint) {
  const getter=kind==="invoice"?ledger.getInvoiceV2:ledger.getExpenseV2;
  const row=check(ok(await getter(id)),calendar,id);
  if(typeof row.updatedAt!=="bigint")bad();
  // A migrated legacy-only invoice lacks canonical line items/money. Print the stored
  // legacy document only once the embedded parent ID/calendar are verified.
  if(kind==="invoice"&&opt(row.legacyInvoice)){
    const legacy=opt(row.legacyInvoice);if(legacy.id!==id||legacy.calendar!==calendar)bad();
  }
  if(kind==="invoice"&&opt(row.total)===null&&opt(row.legacyInvoice)){
    return {record:row,taxLines:[],representation:"legacy",revision:row.updatedAt};
  }
  const taxLines=ok(await (kind==="invoice"?ledger.getInvoiceTaxLines(id):ledger.getExpenseTaxLines(id)));
  if(!Array.isArray(taxLines)||taxLines.length>MAX_ITEMS)bad();
  // Tax line results carry no parent ID. Guard the child read by the native
  // permission check and verify the parent still belongs to the same scope/revision.
  sameRevision(row,check(ok(await getter(id)),calendar,id));
  return {record:row,taxLines,representation:"v2",revision:row.updatedAt};
}
const optionalLabel=(v:any)=>{const m=opt(v);return m===null?"Not recorded":formatMoney(m);};
const partyText=(p:any)=>[p?.name,p?.contact?.[0],p?.address?.address,p?.address?.city,p?.address?.province,p?.address?.postcode,p?.address?.country,p?.email,p?.phone].filter(x=>typeof x==="string"&&x.length).map(escape).join("<br>");
function htmlDocument(detail:any) {
  const r=detail.record,legacy=detail.representation==="legacy"?opt(r.legacyInvoice):null;
  const lifecycle=status(r.lifecycle,invoiceLifecycle),payment=status(r.paymentStatus,invoiceStatus);
  const rows=legacy?legacy.items:r.items;
  if(!Array.isArray(rows)||rows.length>MAX_ITEMS)bad();
  let itemRows:string,totals:string,taxes:string,terms:any[],note:string,issueDate:string,dueDate:string;
  if(legacy){
    const cur=legacy.currency;
    if(typeof cur!=="string"||!/^[^\u0000-\u0020\u007f]{1,16}$/u.test(cur))bad();
    const amount=(v:any)=>{if(typeof v!=="number"||!Number.isFinite(v))bad();return cur+" "+String(v);};
    itemRows=rows.map((x:any)=>"<tr><td>"+escape(x.desc)+"</td><td>"+escape(x.quantity)+"</td><td>"+escape(amount(x.price))+"</td><td>"+escape(Object.keys(x.itype??{})[0])+"</td></tr>").join("");
    totals=`<dt>Recorded cost</dt><dd>${escape(amount(legacy.cost))}</dd><dt>Recorded tax</dt><dd>${escape(amount(legacy.tax.amount))}</dd><dt>Recorded discount</dt><dd>${escape(amount(legacy.discount))}</dd><dt>Recorded adjustment</dt><dd>${escape(amount(legacy.adjust))}</dd><dt>Total as recorded</dt><dd>${escape(amount(legacy.amount))}</dd>`;
    taxes="<p>"+escape(legacy.tax.name)+" "+escape(legacy.tax.number)+" (recorded rate: "+escape(legacy.tax.rate)+")</p>";
    terms=legacy.paymentterms;note=legacy.note;issueDate=utcDate(legacy.idate);dueDate=legacy.duetime===0n?"Not recorded":utcDate(legacy.duetime);
  }else{
    itemRows=rows.map((x:any)=>"<tr><td>"+escape(x.description)+"</td><td>"+escape(x.quantity)+"</td><td>"+escape(formatMoney(x.unitPrice))+"</td><td>"+escape(formatMoney(x.subtotal))+"</td></tr>").join("");
    const adjustment=opt(r.adjustment);let adjustmentText="Not recorded";
    if(adjustment!==null){const keys=Object.keys(adjustment);if(keys.length!==1||!["add","subtract"].includes(keys[0]))bad();adjustmentText=(keys[0]==="subtract"?"−":"+")+formatMoney(adjustment[keys[0]]);}
    totals=`<dt>Subtotal</dt><dd>${escape(optionalLabel(r.subtotal))}</dd><dt>Tax</dt><dd>${escape(optionalLabel(r.tax))}</dd><dt>Adjustment</dt><dd>${escape(adjustmentText)}</dd><dt>Total as recorded</dt><dd>${escape(optionalLabel(r.total))}</dd>`;
    taxes=detail.taxLines.length?"<table><thead><tr><th>Tax</th><th>Registration</th><th>Rate</th><th>Taxable amount</th><th>Amount</th></tr></thead><tbody>"+detail.taxLines.map((x:any)=>`<tr><td>${escape(x.name)} (${escape(x.code)})</td><td>${escape(opt(x.registrationNumber))}</td><td>${escape(x.ratePpm)} ppm</td><td>${escape(formatMoney(x.taxableAmount))}</td><td>${escape(formatMoney(x.amount))}</td></tr>`).join("")+"</tbody></table>":"<p>No detailed tax lines returned.</p>";
    terms=r.paymentTerms;note=r.note;issueDate=utcDate(r.invoiceDate);dueDate=opt(r.dueAt)===null?"Not recorded":utcDate(opt(r.dueAt));
  }
  if(!Array.isArray(terms)||terms.length>MAX_ITEMS)bad();
  const banner=lifecycle==="draft"?"DRAFT — not issued":lifecycle==="voided"?"VOID — not payable":"ISSUED";
  const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Invoice ${escape(r.id)}</title><style>@page{size:letter;margin:16mm}*{box-sizing:border-box}body{font:14px/1.5 system-ui,sans-serif;color:#1d2733;max-width:880px;margin:30px auto;padding:0 20px}h1{font-size:30px;margin:0}h2{font-size:16px;margin-top:24px}.header,.parties{display:flex;justify-content:space-between;gap:24px}.parties>section{flex:1}small{color:#526274}table{width:100%;border-collapse:collapse;margin:14px 0}th,td{text-align:left;vertical-align:top;padding:8px;border-bottom:1px solid #d9e0e6;overflow-wrap:anywhere}th{background:#eef2f5}tr{break-inside:avoid}thead{display:table-header-group}dl{display:grid;grid-template-columns:1fr auto;gap:6px 16px;max-width:420px;margin-left:auto}dd{margin:0;text-align:right;overflow-wrap:anywhere}dt:last-of-type,dd:last-of-type{font-weight:bold;border-top:1px solid #667;padding-top:8px}.note{white-space:pre-wrap;overflow-wrap:anywhere}.banner{font-weight:700;text-transform:uppercase}.footer{border-top:1px solid #ddd;margin-top:28px;padding-top:8px}@media print{body{margin:0;padding:0}.parties{display:flex}h2{break-after:avoid}}</style></head><body><header class="header"><div><h1>Invoice</h1><div>${escape(r.id)}</div><div class="banner">${banner}</div></div><div><div>Invoice date (UTC): ${issueDate}</div><div>Due date (UTC): ${dueDate}</div><div>Payment status: ${escape(payment)}</div></div></header><div class="parties"><section><h2>From</h2>${partyText(legacy?legacy.from:r.issuer)}</section><section><h2>Bill to</h2>${partyText(legacy?legacy.to:r.recipient)}</section></div><h2>Items</h2><table><thead><tr><th>Description</th><th>Quantity</th><th>Unit price</th><th>${legacy?"Item type":"Recorded subtotal"}</th></tr></thead><tbody>${itemRows}</tbody></table><dl>${totals}</dl><h2>Tax details</h2>${taxes}<h2>Payment terms</h2><div class="note">${terms.map(x=>escape(x.name)+": "+escape(x.address)).join("<br>")||"Not recorded"}</div><h2>Notes</h2><div class="note">${escape(note)||"Not recorded"}</div><p class="footer"><small>Read-only copy of stored ICEvent Ledger data. ${legacy?"Legacy floating-point values as recorded; not recomputed.":"Canonical minor-unit amounts as recorded; not recomputed."} No payment or invoice change was made. Not evidence of settlement.</small></p></body></html>`;
  return checkSize({invoiceId:r.id,calendarId:r.calendarId,representation:detail.representation,lifecycle,paymentStatus:payment,mimeType:"text/html",fileName:"invoice.html",html,readOnly:true});
}
// Scope checks apply to the native list and every linked record. A failed
// verification produces an unknown amount, never a guessed zero or debt.
function moneyEqual(a:any,b:any){
  const x=optionalMoney(a),y=optionalMoney(b);
  return x===null||y===null?x===y:x.amount===y.amount&&x.currency===y.currency&&x.decimals===y.decimals;
}
function dueDate(row:any){
  const due=opt(row.dueAt);
  if(due===null||due===0n)return null;
  if(typeof due!=="bigint"||due<0n||due>MAX_DATE)bad();
  return due;
}
async function reviewInvoice(ledger:Actor,listed:any,calendar:bigint,asOf:bigint,until:bigint,start:bigint,end:bigint){
  const id=listed.id;
  const base={invoiceId:id};
  try{
    const row=check(ok(await ledger.getInvoiceV2(id)),calendar,id);
    scopedRows([row],calendar,"invoice",start,end);
    const lifecycle=status(row.lifecycle,invoiceLifecycle),paymentStatus=status(row.paymentStatus,invoiceStatus);
    if(lifecycle!=="issued")return {...base,selection:"excluded",findings:[]};
    const dueAt=dueDate(row),total=optionalMoney(row.total);
    if(typeof row.updatedAt!=="bigint"||row.updatedAt<0n)bad();
    const result={...base,lifecycle,paymentStatus,dueAt,recordedTotal:total,revision:row.updatedAt};
    if(paymentStatus==="paid")return {...result,selection:"paid",findings:[]};
    if(paymentStatus==="refunded"||paymentStatus==="overpaid")
      return {...result,selection:"reconcile",outstanding:null,findings:["reconcile_invoice_payment_status"]};
    const ids=row.paymentIds;
    if(!total||opt(row.legacyInvoice)!==null||!Array.isArray(ids)||ids.length>REVIEW_PAYMENT_CAP||ids.some((x:any)=>typeof x!=="bigint"||x<=0n)||new Set(ids).size!==ids.length)
      return {...result,selection:"unknown_balance",outstanding:null,findings:["verify_invoice_balance"]};
    let settled=0n,active=false;
    for(const pid of ids){
      const payment=check(ok(await ledger.getPayment(pid)),calendar,pid);
      if(!payment.source||Object.keys(payment.source).length!==1||payment.source.invoice!==id)bad();
      const amount=money(payment.amount),state=status(payment.state,paymentState);
      if(amount.currency!==total.currency||amount.decimals!==total.decimals)bad();
      if(state==="settled")settled+=amount.amount;
      if(state==="pending"||state==="secured")active=true;
    }
    const current=check(ok(await ledger.getInvoiceV2(id)),calendar,id);
    sameRevision(row,current);
    if(!Array.isArray(current.paymentIds)||current.paymentIds.length!==ids.length||new Set(current.paymentIds).size!==ids.length||
       current.paymentIds.some((x:any)=>!ids.includes(x))||status(current.lifecycle,invoiceLifecycle)!==lifecycle||
       status(current.paymentStatus,invoiceStatus)!==paymentStatus||!moneyEqual(current.total,row.total)||dueDate(current)!==dueAt||
       current.invoiceDate!==row.invoiceDate)bad();
    if(settled>total.amount||(paymentStatus==="unpaid"&&settled!==0n)||(paymentStatus==="partial"&&(settled===0n||settled>=total.amount)))bad();
    const outstanding={...total,amount:total.amount-settled};
    const selection=outstanding.amount===0n?"zero_balance":dueAt===null?"due_date_unknown":dueAt<asOf?"overdue":dueAt<=until?"due_soon":"not_due";
    const findings:string[]=[];
    if(selection==="overdue")findings.push("follow_up_overdue_receivable");
    if(selection==="due_soon")findings.push("follow_up_upcoming_receivable");
    if(selection==="due_date_unknown")findings.push("verify_invoice_due_date");
    if(active)findings.push("verify_pending_or_secured_payment_before_contact");
    return {...result,selection,settledRecorded:{...total,amount:settled},outstanding,findings};
  }catch{return {...base,selection:"unavailable",outstanding:null,findings:["verify_invoice_read_or_balance"]};}
}
async function reviewExpense(ledger:Actor,listed:any,calendar:bigint,start:bigint,end:bigint){
  const base={expenseId:listed.id};
  try{
    const row=check(ok(await ledger.getExpenseV2(listed.id)),calendar,listed.id);
    scopedRows([row],calendar,"expense",start,end);
    const lifecycle=status(row.lifecycle,expenseLifecycle),paymentStatus=status(row.paymentStatus,expenseStatus);
    if(lifecycle!=="posted"||paymentStatus==="paid")return {...base,selection:"excluded",findings:[]};
    // Native ExpenseV2 has no payable due date or verified outstanding balance.
    if(typeof row.updatedAt!=="bigint"||row.updatedAt<0n)bad();
    return {...base,lifecycle,paymentStatus,effectiveAt:row.effectiveAt,recordedTotal:optionalMoney(row.total),outstanding:null,dueAt:null,revision:row.updatedAt,
      selection:"payment_review",findings:[paymentStatus==="refunded"?"reconcile_expense_refund":paymentStatus==="secured"?"verify_secured_expense_payment":"verify_unpaid_expense_and_due_date"]};
  }catch{return {...base,selection:"unavailable",outstanding:null,dueAt:null,findings:["verify_expense_read"]};}
}
async function reviewFinance(ledger:Actor,a:Record<string,string>,calendar:bigint){
  const kind=a.kind==="receivable"?"invoice":"expense",start=BigInt(a.start),end=BigInt(a.end),asOf=BigInt(a.asOf);
  const until=asOf+BigInt(a.horizonDays)*86400n,page=Number(a.page??"0"),offset=Number(a.offset??"0");
  const filter=filterFor({...a,lifecycle:kind==="invoice"?"issued":"posted"},kind);
  const rows=scopedRows(await (kind==="invoice"?ledger.findInvoicesV2([calendar],filter,BigInt(page)+1n):ledger.findExpensesV2([calendar],filter,BigInt(page)+1n)),calendar,kind,start,end);
  if(rows.length>REVIEW_NATIVE_PAGE||(offset>0&&offset>=rows.length))bad();
  const selected=rows.slice(offset,offset+REVIEW_BATCH),items=[];
  for(const row of selected)items.push(await (kind==="invoice"?reviewInvoice(ledger,row,calendar,asOf,until,start,end):reviewExpense(ledger,row,calendar,start,end)));
  const moreInPage=offset+selected.length<rows.length;
  const pageLimit=page===100&&!moreInPage&&rows.length>0;
  const nextPage=moreInPage?page:rows.length&&!pageLimit?page+1:null;
  return checkSize({calendarId:calendar,kind:a.kind,start,endExclusive:end,asOf,dueThrough:until,page:String(page),offset:String(offset),
    nextPage:nextPage===null?null:String(nextPage),nextOffset:nextPage===null?null:moreInPage?String(offset+selected.length):"0",
    coverage:pageLimit?"page_limit_reached":rows.length===0?"empty_page":"bounded_visible_records",
    readOnly:true,tasksPersisted:false,executionAllowed:false,items,
    limitations:["Current recorded Ledger state, not historical as-of balances; date filter is record date, not due date. Older invoices may need earlier windows.",
      "Non-atomic caller-visible observations; only verified linked settled amounts in the recorded currency/scale are deducted. Pending/secured payments require checking before contact. No totals across pages.",
      "Expense effectiveAt is not a due date. Expense outstanding balance and payment deadline are unknown. No payment, messaging or Todo mutation."]});
}
export async function financeRead(ledger:Actor,op:string,a:Record<string,string>){
  const calendar=BigInt(a.calendar),id=a.id===undefined?undefined:BigInt(a.id);
  if(op==="invoice"||op==="expense"){
    const row=check(ok(await (op==="invoice"?ledger.getInvoiceV2(a.invoiceId):ledger.getExpenseV2(id))),calendar,op==="invoice"?a.invoiceId:id);
    return summary(row,op);
  }
  if(op==="invoices"||op==="expenses"){
    const kind=op==="invoices"?"invoice":"expense", f=filterFor(a,kind);
    const rows=await (kind==="invoice"?ledger.findInvoicesV2([calendar],f,BigInt(a.page??"0")+1n):ledger.findExpensesV2([calendar],f,BigInt(a.page??"0")+1n));
    return checkSize(scopedRows(rows,calendar,kind,BigInt(a.start),BigInt(a.end)).map((r:any)=>summary(r,kind)));
  }
  if(op==="invoice_detail"||op==="invoice_print"||op==="expense_detail"){
    const detail=await getCheckedTaxDetail(ledger,op==="expense_detail"?"expense":"invoice",calendar,op==="expense_detail"?id!:a.invoiceId);
    return op==="invoice_print"?htmlDocument(detail):checkSize(detail);
  }
  if(op==="payment"){
    const row=check(ok(await ledger.getPayment(id)),calendar,id);
    money(row.amount);status(row.state,paymentState);
    return checkSize(row);
  }
  if(op==="invoice_payments"){
    const row=check(ok(await ledger.getInvoiceV2(a.invoiceId)),calendar,a.invoiceId);
    const ids=row.paymentIds;
    if(!Array.isArray(ids)||ids.length>MAX_LINKED_PAYMENTS||ids.some((x:any)=>typeof x!=="bigint"||x<=0n)||new Set(ids).size!==ids.length)bad();
    const payments=[];
    for(const pid of ids){
      const payment=check(ok(await ledger.getPayment(pid)),calendar,pid);
      if(!payment.source||payment.source.invoice!==a.invoiceId)bad();
      money(payment.amount);status(payment.state,paymentState);payments.push(payment);
    }
    const current=check(ok(await ledger.getInvoiceV2(a.invoiceId)),calendar,a.invoiceId);
    sameRevision(row,current);
    if(!Array.isArray(current.paymentIds)||current.paymentIds.length!==ids.length||current.paymentIds.some((x:any)=>!ids.includes(x)))bad();
    return checkSize({invoiceId:a.invoiceId,calendarId:calendar,invoicePaymentStatus:status(row.paymentStatus,invoiceStatus),payments,coverage:"linked IDs verified; not a cash-flow or outstanding-balance calculation"});
  }
  if(op==="finance_followup_review")return reviewFinance(ledger,a,calendar);
  if(op==="finance_report"){
    const start=BigInt(a.start),end=BigInt(a.end);
    const [invoices,expenses]=await Promise.all([
      loadPages(p=>ledger.findInvoicesV2([calendar],filterFor(a,"invoice"),p),calendar,"invoice",start,end),
      loadPages(p=>ledger.findExpensesV2([calendar],filterFor(a,"expense"),p),calendar,"expense",start,end),
    ]);
    const period={start,endExclusive:end,timezone:"UTC"};
    if(invoices===null||expenses===null)return {calendarId:calendar,period,status:"incomplete",reason:"Ledger page safety limit reached; use a shorter interval. No partial totals returned."};
    return checkSize({calendarId:calendar,period,status:"scanned_visible_records",basis:"Issued invoices by invoiceDate; posted expenses by effectiveAt. UTC months. Amounts are recorded integer minor units, grouped by currency and decimals; null means no recorded amount.",invoices:amounts(invoices,"invoice"),expenses:amounts(expenses,"expense"),limitations:["Non-atomic, caller-visible reads only; empty results do not prove zero activity.","Draft/voided excluded. Legacy-only and missing amounts counted, not guessed or combined.","Invoice payment status counts are not paid amounts or receivables; no profit, cash-flow, tax-return or balance calculation."]});
  }
  return bad();
}
