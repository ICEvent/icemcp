import { createHash } from "node:crypto";
import { CompactEncrypt, compactDecrypt } from "jose";
import { Actor, HttpAgent } from "@icp-sdk/core/agent";
import { IDL } from "@icp-sdk/core/candid";
import { Ed25519KeyIdentity, DelegationChain, DelegationIdentity, isDelegationValid } from "@icp-sdk/core/identity";
import { ICEVENT_CANISTER_ID } from "./canisters/icevent.js";

type Command = (...args: (string | number)[]) => Promise<unknown>;
const redis: Command = async (...args) => {
  const url = new URL(process.env.ICEVENT_REDIS_URL!);
  if (url.protocol !== "https:" || !process.env.ICEVENT_REDIS_TOKEN) throw Error();
  const response = await fetch(url,{method:"POST",redirect:"error",signal:AbortSignal.timeout(4000),
    headers:{Authorization:"Bearer "+process.env.ICEVENT_REDIS_TOKEN,"Content-Type":"application/json"},
    body:JSON.stringify(args)});
  if (!response.ok) throw Error();
  const data = await response.json() as {error?:unknown;result:unknown};
  if (data.error) throw Error();
  return data.result;
};

async function member(identity: DelegationIdentity, calendar: string) {
  const actor = Actor.createActor<{getMyCalendarRole(id:bigint):Promise<unknown[]>}>(
    () => IDL.Service({getMyCalendarRole:IDL.Func([IDL.Nat],[IDL.Opt(IDL.Reserved)],["query"])}),
    {agent:new HttpAgent({host:"https://ic0.app",identity}),canisterId:ICEVENT_CANISTER_ID});
  return (await actor.getMyCalendarRole(BigInt(calendar))).length === 1;
}

type Session = { key:string; calendar:string; until:number; chain?:string };
export function binding(issuer:string, resource:string, sub:string, command = redis, verify = member) {
  const secret = Buffer.from(process.env.ICEVENT_BINDING_KEY ?? "", "base64url");
  if (secret.length !== 32) throw Error();
  const id = "icemcp:"+createHash("sha256").update(JSON.stringify([issuer,resource,sub])).digest("hex");
  const seal = (value:Session) => new CompactEncrypt(Buffer.from(JSON.stringify(value)))
    .setProtectedHeader({alg:"dir",enc:"A256GCM",kid:id}).encrypt(secret);
  async function open(raw:string):Promise<Session> {
    const {plaintext,protectedHeader} = await compactDecrypt(raw,secret,{
      keyManagementAlgorithms:["dir"],contentEncryptionAlgorithms:["A256GCM"]});
    const session = JSON.parse(Buffer.from(plaintext).toString());
    if (protectedHeader.kid !== id || session.until <= Date.now()) throw Error();
    return session;
  }
  function restore(session:Session) {
    const key = Ed25519KeyIdentity.fromJSON(session.key);
    const chain = DelegationChain.fromJSON(session.chain!);
    const last = chain.delegations.at(-1)?.delegation;
    if (!last || !Buffer.from(last.pubkey).equals(Buffer.from(key.getPublicKey().toDer())) ||
        !isDelegationValid(chain) || chain.delegations.some(d => d.delegation.targets !== undefined) ||
        last.expiration > BigInt(Date.now()+960000)*1000000n) throw Error();
    return DelegationIdentity.fromDelegation(key,chain);
  }
  return {
    async begin(calendar:string) {
      if (typeof calendar !== "string" || !/^[1-9][0-9]{0,19}$/.test(calendar)) throw Error();
      const key = Ed25519KeyIdentity.generate();
      const value = await seal({calendar,key:JSON.stringify(key),until:Date.now()+180000});
      if (await command("SET",id+":pending",value,"EX",180) !== "OK") throw Error();
      return {publicKey:Array.from(key.getPublicKey().toDer())};
    },
    async finish(chain:string, allowed:(calendar:string)=>boolean = ()=>false) {
      const raw = await command("GET",id+":pending");
      if (typeof raw !== "string" || typeof chain !== "string" || chain.length > 32768) throw Error();
      const session = await open(raw);
      session.chain = chain;
      const identity = restore(session);
      if (identity.getPrincipal().toText() !== sub || !allowed(session.calendar) || !await verify(identity,session.calendar)) throw Error();
      session.until = Math.min(Date.now()+900000,...DelegationChain.fromJSON(chain).delegations
        .map(d=>Number(d.delegation.expiration/1000000n)));
      const ttl = session.until-Date.now();
      const script = "if redis.call('GET',KEYS[1])~=ARGV[1] then return 0 end redis.call('DEL',KEYS[1]) redis.call('PSETEX',KEYS[2],ARGV[2],ARGV[3]) return 1";
      if (ttl <= 0 || await command("EVAL",script,2,id+":pending",id,raw,ttl,await seal(session)) !== 1) throw Error();
      return {calendar:session.calendar,until:session.until,principal:identity.getPrincipal().toText()};
    },
    async read() {
      const raw = await command("GET",id);
      if (typeof raw !== "string") return;
      const session = await open(raw);
      return {identity:restore(session),calendar:session.calendar,until:session.until};
    },
    async revoke() { await command("DEL",id,id+":pending"); return {revoked:true}; }
  };
}
