// Called only after bearer verification and the operator's Origin allowlist.
export function canLookupGrokConsent(payload: Record<string,unknown>,origin?:string){
  const id=payload.client_id;
  return payload.scope==="icevent.read" && payload.grok_consent_lookup===true &&
    typeof id==="string" && /^(?:icevent-grok(?:-|$)|ice-dcr\.)/.test(id) &&
    (!origin||origin==="https://grok.com"||origin==="https://console.x.ai") &&
    !(process.env.ICEVENT_MCP_READ_ONLY_CLIENT_IDS??"").split(",").map(v=>v.trim()).includes(id);
}
