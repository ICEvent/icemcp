import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Ed25519KeyIdentity, Ed25519PublicKey, DelegationChain } from "@icp-sdk/core/identity";
import { binding } from "../dist/binding.js";

test("encrypted account bindings, membership, expiry, replay and revocation",async()=>{
  process.env.ICEVENT_BINDING_KEY=randomBytes(32).toString("base64url");
  const db = new Map();
  async function command(op,...a) {
    if(op==="SET"){db.set(a[0],a[1]);return "OK";}
    if(op==="GET")return db.get(a[0]);
    if(op==="DEL"){a.forEach(k=>db.delete(k));return;}
    assert.equal(op,"EVAL");
    const [,,pending,id,raw,ttl,value]=a;
    if(db.get(pending)!==raw)return 0;
    assert.ok(ttl>0 && ttl<=900000);
    db.delete(pending);db.set(id,value);return 1;
  }
  const owner=Ed25519KeyIdentity.generate();
  const make=(sub,verify=async(identity,c)=>identity.getPrincipal().toText()===owner.getPrincipal().toText() && c==="682")=>
    binding("issuer","aud",sub,command,verify);
  const subject=owner.getPrincipal().toText();
  const a=make(subject),b=make(Ed25519KeyIdentity.generate().getPrincipal().toText());
  const allowed=c=>c==="682";
  async function sign(key,ttl=60000){
    return JSON.stringify(await DelegationChain.create(owner,Ed25519PublicKey.fromDer(new Uint8Array(key)),
      new Date(Date.now()+ttl)));
  }
  await assert.rejects(a.begin("0"));
  await assert.rejects(a.finish(await sign((await a.begin("683")).publicKey),allowed));
  const {publicKey}=await a.begin("682");
  await assert.rejects(a.finish(await sign(publicKey,-10000),allowed));
  await assert.rejects(a.finish(await sign(publicKey,1800000),allowed));
  const proof=await sign(publicKey);
  await b.begin("682");
  await assert.rejects(b.finish(proof,allowed));
  await assert.rejects(b.finish(await sign((await b.begin("682")).publicKey),allowed));
  await assert.rejects(a.finish(proof,()=>false));
  assert.equal((await a.finish(proof,allowed)).calendar,"682");
  await assert.rejects(a.finish(proof,allowed));
  assert.equal((await a.read()).identity.getPrincipal().toText(),owner.getPrincipal().toText());
  assert.equal(await b.read(),undefined);
  assert.ok([...db.values()].every(v=>v.split(".").length===5));
  const active=[...db.keys()].find(k=>!k.endsWith(":pending"));
  const other=[...db.keys()].find(k=>k.endsWith(":pending")).slice(0,-8);
  db.set(other,db.get(active));
  await assert.rejects(b.read());
  await a.revoke();
  assert.equal(await a.read(),undefined);
  const race=make(subject,async()=>{await a.revoke();return true;});
  await assert.rejects(race.finish(await sign((await race.begin("682")).publicKey),allowed));
  assert.equal(await a.read(),undefined);
});
