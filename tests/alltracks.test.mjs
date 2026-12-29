import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { IDL } from '@icp-sdk/core/candid';
import { createAllTracksServer, publicTrails, trailIDL } from '../dist/alltracks/server.js';

const row={id:9007199254740993n,name:'Lake',description:'Walk',distance:2,elevationGain:3,
  duration:4,ttype:{tloop:null},difficulty:{easy:null},tags:['lake'],createdBy:'PRIVATE',trailfile:'PRIVATE'};
async function open(t, api) {
  const app=createAllTracksServer(api), client=new Client({name:'test',version:'1'});
  const [a,b]=InMemoryTransport.createLinkedPair();
  t.after(async()=>{await client.close();await app.close()});
  await app.connect(a); await client.connect(b);
  return client;
}

test('only public trail queries are registered and dispatched',async t=>{
  const c=await open(t,{});
  const {tools}=await c.listTools();
  assert.deepEqual(tools.map(x=>x.name),['alltracks_search_trails','alltracks_filter_trails','alltracks_get_trail']);
  assert.ok(tools.every(x=>x.annotations.readOnlyHint));
  for(const name of ['alltracks_get_track','icevent_private_get_todo','alltracks_create_trail']){
    assert.equal((await c.callTool({name,arguments:{}})).isError,true);
  }
  const service=trailIDL({IDL});
  assert.deepEqual(service._fields.map(([k])=>k).sort(),['getTrail','getTrails','searchTrails']);
});

test('search uses zero-based Nat pagination and omits private fields',async t=>{
  let args;
  const c=await open(t,{searchTrails:async(...a)=>{args=a;return [row]}});
  const result=await c.callTool({name:'alltracks_search_trails',arguments:{term:' Lake '}});
  assert.deepEqual(args,['Lake',0n,10n]);
  assert.doesNotMatch(result.content[0].text,/PRIVATE/);
  assert.equal(JSON.parse(result.content[0].text).trails[0].id,String(row.id));
});

test('invalid filters, overlarge pages and numeric IDs fail before backend access',async t=>{
  let count=0;
  const hit=async()=>{count++;return []};
  const c=await open(t,{searchTrails:hit,getTrail:hit});
  for(const args of [{term:' '},{term:'x',page:-1},{term:'x',pageSize:26},{term:'x',owner:'other'}]){
    assert.equal((await c.callTool({name:'alltracks_search_trails',arguments:args})).isError,true);
  }
  for(const id of [-1,1,'-1','01','1.0','9'.repeat(40)]){
    assert.equal((await c.callTool({name:'alltracks_get_trail',arguments:{id}})).isError,true);
  }
  assert.equal(count,0);
});

test('detail preserves large IDs and distinguishes empty, mismatched and failed reads',async t=>{
  const c=await open(t,{getTrail:async id=>{
    if(id===1n)return [];
    if(id===2n)throw Error('PRIVATE');
    return [row];
  }});
  const read=id=>c.callTool({name:'alltracks_get_trail',arguments:{id}});
  assert.equal(JSON.parse((await read(String(row.id))).content[0].text).id,String(row.id));
  for(const [id,msg] of [['1','Trail not found'],['2','Trail service unavailable'],['3','Unexpected trail ID']]){
    const r=await read(id);assert.equal(r.isError,true);assert.equal(r.content[0].text,msg);
  }
});

test('requires configured backend and rejects anonymous and management IDs',()=>{
  for(const id of [undefined,'2vxsx-fae','aaaaa-aa'])assert.throws(()=>publicTrails(id));
});

test('independent HTTP handler exposes only the AllTracks public MCP route',async t=>{
  const {createServer}=await import('node:http');
  const {once}=await import('node:events');
  const {allTracksHandler}=await import('../dist/alltracks/http.js');
  const server=createServer(allTracksHandler({}));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const url='http://127.0.0.1:'+server.address().port;
  assert.equal((await fetch(url+'/mcp/private')).status,404);
  assert.equal((await fetch(url+'/mcp/public',{headers:{origin:'https://other.example'}})).status,403);
  assert.equal((await fetch(url+'/mcp/public')).status,405);
  const res=await fetch(url+'/mcp/public',{method:'POST',
    headers:{'content-type':'application/json',accept:'application/json, text/event-stream'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}})});
  assert.deepEqual((await res.json()).result.tools.map(t=>t.name),['alltracks_search_trails','alltracks_filter_trails','alltracks_get_trail']);
});

test('filter maps categories to Candid variants without mixing difficulty and route type',async t=>{
  const calls=[];
  const c=await open(t,{getTrails:async(...args)=>{calls.push(args);return [row]}});
  const run=(by,value)=>c.callTool({name:'alltracks_filter_trails',arguments:{by,value,page:2,pageSize:3}});
  const r=await run('type','loop');
  assert.equal(JSON.parse(r.content[0].text).trails[0].type,'loop');
  await run('difficulty','moderate');
  assert.equal((await run('type','easy')).isError,true);
  assert.equal((await run('difficulty','loop')).isError,true);
  assert.deepEqual(calls,[[{ttype:{tloop:null}},2n,3n],[{difficulty:{moderate:null}},2n,3n]]);
});
