import { previewTool, preview } from "./tourPreview.js";
export { previewTool };
import { Actor, HttpAgent } from "@icp-sdk/core/agent";
import { Ed25519KeyIdentity } from "@icp-sdk/core/identity";
import { readFileSync } from "node:fs";
import { ICEVENT_CANISTER_ID } from "./canisters/icevent.js";

import { createReadIdls, readDispatcher, type Core, type Solutions } from "./readDispatcher.js";
import { IDL } from "@icp-sdk/core/candid";
export const {coreIDL,solutionsIDL,ledgerIDL,ramIDL}=createReadIdls(IDL);
export { privateTools } from "./readDispatcher.js";
const pattern = "^(0|[1-9][0-9]{0,19})$";

export function configurePrivate() {
  const path = process.env.ICEVENT_IDENTITY_FILE;
  if (!path || process.env.MCP_PUBLIC_ONLY === "true" || process.env.VERCEL_PROJECT_NAME === "icemcp-public") return;
  const allowed = (process.env.ICEVENT_CALENDARS ?? "").split(",");
  if (!allowed.every(x => new RegExp(pattern).test(x) && x !== "0")) throw Error("Invalid ICEVENT_CALENDARS");
  let identity: Ed25519KeyIdentity;
  try {
    identity = Ed25519KeyIdentity.fromJSON(readFileSync(path, "utf8"));
  } catch {
    throw Error("Cannot load ICEvent identity");
  }
  return signedReader(allowed, identity);
}

export function signedReader(allowed: string[], identity: import("@icp-sdk/core/agent").Identity) {
  const agent = new HttpAgent({ host: "https://ic0.app", identity });
  return privateReader(allowed, Actor.createActor<Core>(coreIDL, {agent, canisterId: ICEVENT_CANISTER_ID}),
    Actor.createActor<Solutions>(solutionsIDL, {agent, canisterId: "fkyth-qaaaa-aaaaj-qsnma-cai"}),
    Actor.createActor(ledgerIDL,{agent,canisterId:"7qstd-hiaaa-aaaak-aariq-cai"}),
    Actor.createActor(ramIDL,{agent,canisterId:"pxu6k-jaaaa-aaaap-aaamq-cai"}));
}

export function privateReader(allowed: string[], core: Core, solutions: Solutions, ledger?: Parameters<typeof readDispatcher>[3], ram?: Parameters<typeof readDispatcher>[4]) {
  const read = readDispatcher(allowed, core, solutions, ledger, ram);
  return async (name: string, args: Record<string, unknown>) => {
    if (name === previewTool.name) return preview(args, allowed, core);
    return read(name, args);
  };
}
