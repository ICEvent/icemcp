import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,copyFile,mkdir,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import legacy,{handleMcp} from '../dist/http/api/mcp.js';
import publicMcp from '../dist/http/api/public-mcp.js';
function response(){
 return {status:0,headers:{},writeHead(status,headers){this.status=status;this.headers=headers},end(){}};
}
test('private deployment denies legacy MCP ingress',async()=>{
 const old=process.env.ICEVENT_BINDING_MODE;
 process.env.ICEVENT_BINDING_MODE='iceauth';
 try{
  for(const handler of [legacy,publicMcp])for(const method of ['GET','POST']){
   const res=response();await handler({method},res);assert.equal(res.status,404);assert.equal(res.headers['Cache-Control'],'no-store');
  }
  const res=response();await handleMcp({method:'POST'},res,false,async()=>assert.fail('legacy reader invoked'));assert.equal(res.status,404);
  const remote=Object.assign(async()=>assert.fail('reader invoked'),{remoteReadOnly:true});
  const get=response();await handleMcp({method:'GET'},get,false,remote);assert.equal(get.status,405);assert.equal(get.headers.Allow,'POST');
 }finally{if(old===undefined)delete process.env.ICEVENT_BINDING_MODE;else process.env.ICEVENT_BINDING_MODE=old}
});
test('static build isolates private and public assets',async()=>{
 const root=await mkdtemp(join(tmpdir(),'icemcp-static-'));
 try{
  await mkdir(join(root,'scripts'));
  await copyFile(new URL('../scripts/build-static.mjs',import.meta.url),join(root,'scripts','build-static.mjs'));
  for(const name of ['connect.html','connect.js'])await writeFile(join(root,name),'fixture');
  await mkdir(join(root,'public'));await writeFile(join(root,'public','stale.txt'),'fixture');
  const run=mode=>execFileSync(process.execPath,[join(root,'scripts','build-static.mjs')],{env:{...process.env,ICEVENT_BINDING_MODE:mode}});
  run('iceauth');assert.deepEqual(await readdir(join(root,'public')),['index.html']);
  run('public');assert.deepEqual((await readdir(join(root,'public'))).sort(),['connect.html','connect.js']);
  run('iceauth');assert.deepEqual(await readdir(join(root,'public')),['index.html']);
 }finally{await rm(root,{recursive:true,force:true})}
});
