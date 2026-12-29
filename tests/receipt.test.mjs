import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {iceauthReader} from '../dist/iceauthReader.js';
import {createMcpServer} from '../dist/createServer.js';
import {receiptTool,receiptPermission} from '../dist/receipt.js';
const args={calendar:'42',requestId:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',confirmed:true,merchant:'Example',date:'2026-12-27',currency:'CAD',reference:'567',subtotal:1000,tax:120,total:1120};
for(const permission of [receiptPermission,'icevent.todo.manage'])test('receipt tools with '+permission,async()=>{
 let calls=0;
 const reader=iceauthReader({issuer:'https://example.org',key:randomBytes(32).toString('base64url'),token:'test',resources:['calendar:42'],taskCalendar:'selected',
  businessApproval:{permission,approvalId:'a'.repeat(43)},fetcher:async(url,opts)=>{
   assert.equal(opts.headers['x-iceauth-business-approval'],'a'.repeat(43));
   assert.equal(JSON.parse(opts.body).operation,'create_receipt_expense');
   calls++;return Response.json({result:{status:'saved',expenseId:'1'}});
  }});
 const server=createMcpServer(false,reader),client=new Client({name:'test',version:'1'});
 const [a,b]=InMemoryTransport.createLinkedPair();
 await server.connect(a);await client.connect(b);
 try{
  const name=receiptTool.name,authorized=permission===receiptPermission;
  assert.equal((await client.listTools()).tools.some(t=>t.name===name),authorized);
  assert.ok(!(await client.listTools()).tools.some(t=>t.name.endsWith("record_payment")));
  for(const change of [{calendar:'682'},{tax:0},{confirmed:false}]){
   assert.ok((await client.callTool({name,arguments:{...args,...change}})).isError);
  }
  assert.equal(calls,0);
  const result=await client.callTool({name,arguments:args});
  assert.equal(!!result.isError,!authorized);
  assert.equal(calls,authorized?1:0);
 }finally{await client.close();await server.close()}
});
test('finance exposes writes and a receipt lookup with separate proof, preserving receipt name',async()=>{
 const operations=[];
 const reader=iceauthReader({issuer:'https://example.org',key:randomBytes(32).toString('base64url'),token:'test',resources:['calendar:42'],taskCalendar:'selected',
  businessApproval:{permission:'icevent.finance.manage',approvalId:'f'.repeat(43)},fetcher:async(url,opts)=>{
   assert.equal(opts.headers['x-iceauth-business-approval'],'f'.repeat(43));
   operations.push(JSON.parse(opts.body).operation);
   return Response.json({result:{status:'saved'}});
  }});
 const server=createMcpServer(false,reader),client=new Client({name:'test',version:'1'});
 const [a,b]=InMemoryTransport.createLinkedPair();
 await server.connect(a);await client.connect(b);
 try{
  const {merchant,subtotal,tax,...rest}=args;
  const base={...rest,payer:'Customer',payee:'Business'};
  const tools=(await client.listTools()).tools.map(t=>t.name);
  for(const [op,input] of [
   ['create_receipt_expense',args],
   ['create_invoice_draft',{...base,description:'Service',quantity:1,unitPrice:subtotal,tax,kind:'service',dueDate:args.date}],
   ['create_voucher',{...base,description:'Service',subtotal,tax,taxLines:[{country:'CA',code:'Tax',amount:tax,taxable:subtotal,ratePpm:120000}]}],
   ['record_payment',{...base,source:'invoice',sourceId:'INV1',method:'cash'}],
   ['finance_operation_status',{calendar:'42',requestId:args.requestId}]
  ]){
   const name='icevent_private_'+op;
   assert.ok(tools.includes(name));
   assert.ok(!(await client.callTool({name,arguments:input})).isError);
  }
  assert.deepEqual(operations,['create_finance_receipt','create_invoice_draft','create_voucher','record_payment','finance_operation_status']);
 }finally{await client.close();await server.close()}
});
