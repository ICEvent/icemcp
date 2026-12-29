import type { ServerResponse } from "node:http";
import { Principal } from "@icp-sdk/core/principal";
import { z } from "zod";
import { createToolServer, serveStateless, toText, verifyBearer, type ParsedRequest } from "../core/index.js";

const scope = "alltracks.read";
const resource = "alltracks:my-tracks";
const pageSchema = z.strictObject({
  page: z.int().min(0).max(10000).default(0),
  pageSize: z.int().min(1).max(25).default(10),
});
const detailSchema = z.strictObject({ id: z.string().trim().min(1).max(256) });
const track = z.object({
  id: z.string(), name: z.string(), length: z.number(), duration: z.number(),
  elevation: z.number(), isPublic: z.boolean(), createdBy: z.string(),
});
const listName = "alltracks_my_tracks";
const detailName = "alltracks_my_track";
const tools = [
  { name: listName, description: "List my tracks, including private tracks. Page numbers start at zero.", inputSchema: z.toJSONSchema(pageSchema, {io:"input"}) },
  { name: detailName, description: "Get one of my tracks by ID, without GPS data or file links.", inputSchema: z.toJSONSchema(detailSchema) },
].map(tool=>({...tool,annotations:{ readOnlyHint:true, destructiveHint:false, openWorldHint:true }}));

type Request = { page:number; pageSize:number } | { id:string };
type Config = Parameters<typeof verifyBearer>[1] & {
  clientId:string;
  // The gateway must verify the original token and active grant on each read.
  read:(token:string,input:Request)=>Promise<unknown>;
};
const denied = () => ({ isError:true, content:[{type:"text" as const,text:"Track unavailable"}] });

export function privateAllTracks(config:Config) {
  const url = new URL(config.resource);
  if (!config.clientId || new URL(config.issuer).origin !== config.issuer ||
      !config.issuer.startsWith("https://") || url.protocol !== "https:" ||
      config.resource !== url.origin + "/mcp/private") throw Error("Invalid AllTracks configuration");
  const metadata = "/.well-known/oauth-protected-resource/mcp/private";
  return async (req:ParsedRequest,res:ServerResponse) => {
    res.setHeader("Cache-Control","no-store");
    if (req.headers.origin) return res.writeHead(403).end();
    if (req.url === metadata && req.method === "GET") {
      return res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify({
        resource:config.resource, authorization_servers:[config.issuer], scopes_supported:[scope],
      }));
    }
    if (req.url !== url.pathname) return res.writeHead(404).end();
    const auth = await verifyBearer(req.headers.authorization,config,scope);
    if (auth.status !== 200) {
      if (auth.status === 401) res.setHeader("WWW-Authenticate",'Bearer resource_metadata="'+url.origin+metadata+'", scope="'+scope+'"');
      return res.writeHead(auth.status).end();
    }
    const p = auth.payload;
    if (p.aud !== config.resource || p.client_id !== config.clientId || p.scope !== scope ||
        !Array.isArray(p.resources) || p.resources.length !== 1 || p.resources[0] !== resource ||
        typeof p.grant_id !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(p.grant_id)) return res.writeHead(403).end();
    try {
      const subject = Principal.fromText(p.sub);
      if (subject.isAnonymous() || !subject.toUint8Array().length || subject.toText() !== p.sub) throw Error();
    } catch { return res.writeHead(403).end(); }

    await serveStateless(req,res,()=>createToolServer({name:"alltracks-private",version:"0.1.0"},
      async()=>({tools}),async({params})=>{
        try {
          const input = params.name === listName ? pageSchema.parse(params.arguments ?? {}) :
            params.name === detailName ? detailSchema.parse(params.arguments) : null;
          if (!input) return denied();
          const rows = z.array(track).max("id" in input ? 1 : input.pageSize).parse(await config.read(auth.token,input));
          if (rows.some(row=>row.createdBy !== p.sub) ||
              ("id" in input && rows[0]?.id !== input.id)) return denied();
          const summaries = rows.map(({createdBy,...summary})=>summary);
          return { content:[{type:"text",text:toText("id" in input ? summaries[0] : summaries)}] };
        } catch { return denied(); }
      }),"post-only");
  };
}

// Server-side only. Keep this credential out of browser and tool arguments.
export function privateAllTracksGateway(config: Omit<Config,"read">, serviceKey:string, send:typeof fetch=fetch) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(serviceKey)) throw Error("Invalid service key");
  const endpoint=new URL("/alltracks/read",config.issuer).href;
  return privateAllTracks({...config,read:async(token,input)=>{
    const response=await send(endpoint,{
      method:"POST", redirect:"error", cache:"no-store", signal:AbortSignal.timeout(15000),
      headers:{authorization:"Bearer "+token,"content-type":"application/json","x-alltracks-service":serviceKey},
      body:JSON.stringify(input),
    });
    if(response.status!==200) throw Error("Track unavailable");
    return response.json();
  }});
}
