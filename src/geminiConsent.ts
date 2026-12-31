// Only use with the verified ICEAuth JWT. This permits an approval lookup,
// never a direct write. Explicit operator restrictions take precedence.
export function canLookupGeminiConsent(payload: Record<string,unknown>,thirdParty:boolean){
  const id=payload.client_id;
  return !thirdParty && payload.scope==="icevent.read" && payload.gemini_consent_lookup===true &&
    typeof id==="string" && (id==="icevent-gemini"||id.startsWith("ice-dcr.")) &&
    !(process.env.ICEVENT_MCP_READ_ONLY_CLIENT_IDS??"").split(",").map(v=>v.trim()).includes(id);
}
