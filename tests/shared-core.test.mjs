import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Principal } from '@icp-sdk/core/principal';
import { createToolServer } from '../dist/core/server.js';
import { createMcpServer, serialize, toText } from '../dist/createServer.js';

async function connect(t, server) {
  const [left,right] = InMemoryTransport.createLinkedPair();
  const client = new Client({name:'test',version:'1'});
  t.after(async()=>{ await client.close(); await server.close(); });
  await server.connect(right);
  await client.connect(left);
  return client;
}

test('concurrent adapters keep their identity, tools and callbacks',async t=>{
  await Promise.all(['one','two'].map(async name=>{
    const server=createToolServer({name,version:'1'},
      async()=>({tools:[{name,inputSchema:{type:'object'}}]}),
      async req=>({content:[{type:'text',text:name+req.params.arguments.value}]}));
    const client=await connect(t,server);
    assert.equal(client.getServerVersion().name,name);
    assert.deepEqual((await client.listTools()).tools.map(t=>t.name),[name]);
    assert.equal((await client.callTool({name,arguments:{value:7}})).content[0].text,name+'7');
  }));
});
test('calendar public server rejects private calls even when the name is known',async t=>{
  const client=await connect(t,createMcpServer(true));
  const names=(await client.listTools()).tools.map(t=>t.name).sort();
  assert.deepEqual(names,['icevent_get_public_event','icevent_get_registration_status','icevent_list_public_events']);
  assert.equal((await client.callTool({name:'icevent_private_get_todo',arguments:{}})).isError,true);
});
test('legacy IC serialization exports retain values and own keys',()=>{
  const value=JSON.parse('{"__proto__":{"x":1}}');
  assert.deepEqual(serialize(value),value);
  assert.deepEqual(JSON.parse(toText([1n,Principal.anonymous(),new Uint8Array([2]),undefined])),['1','2vxsx-fae',[2],null]);
});
