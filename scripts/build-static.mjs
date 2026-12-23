import {mkdir,copyFile,rm} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const out=new URL('public/',root);
await rm(out,{recursive:true,force:true});
await mkdir(out,{recursive:true});
if(process.env.ICEVENT_BINDING_MODE!=='iceauth')for(const name of ['connect.html','connect.js'])await copyFile(new URL(name,root),new URL(name,out));
