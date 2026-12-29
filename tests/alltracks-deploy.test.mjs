import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

test('AllTracks deployment is isolated from ICEvent routes, business adapters and secrets', t=>{
  const tmp=mkdtempSync(join(tmpdir(),'alltracks-'));
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  const dest=join(tmp,'stage');
  const stage=()=>execFileSync(process.execPath,['scripts/stage-alltracks.mjs',dest],{stdio:'pipe'});
  stage();
  assert.deepEqual(readdirSync(join(dest,'api')),['alltracks.ts']);
  assert.deepEqual(readdirSync(join(dest,'src')).sort(),['alltracks','core']);
  const files=readdirSync(dest,{recursive:true});
  assert.ok(!files.some(p=>/private|\.env|\.pem|\.key|\.vercel|connect\.js/.test(p)));
  const config=JSON.parse(readFileSync(join(dest,'vercel.json'),'utf8'));
  assert.deepEqual(config.rewrites,[{source:'/mcp/public',destination:'/api/alltracks'}]);
  assert.throws(stage);
});

test('Vercel entry normalizes the exact function rewrite and keeps unrelated routes closed',async t=>{
 const {readFileSync}=await import('node:fs');
 const {transpileModule,ModuleKind,ScriptTarget}=await import('typescript');
 const source=readFileSync('adapters/alltracks/entry.ts','utf8');
 const {outputText}=transpileModule(source,{compilerOptions:{module:ModuleKind.CommonJS,target:ScriptTarget.ES2022}});
 const exports={};
 const seen=[];
 const stub=()=>({configuredHandler:()=>async req=>{seen.push(req.url)}});
 new Function('exports','require',outputText)(exports,stub);
 for(const url of ['/api/alltracks','/mcp/public','/mcp/public?version=2','https://example.org/api/alltracks?x=1','/mcp/private','/api/alltracks/extra']){
   await exports.default({url},{});
 }
 assert.deepEqual(seen,['/mcp/public','/mcp/public','/mcp/public','/mcp/public','/mcp/private','/api/alltracks/extra']);
});
