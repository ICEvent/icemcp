import {z} from "zod";
const id=z.string().regex(/^[1-9][0-9]{0,19}$/);
const time=z.string().regex(/^[1-9][0-9]{0,9}$/);
const rev=z.string().regex(/^[a-f0-9]{64}$/);
const requestId=z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
const fields={title:z.string().min(1).max(200),description:z.string().max(8000),start:time,end:time,tz:z.string().min(1).max(100),
 location:z.strictObject({kind:z.enum(["address","url","geo"]),value:z.string().max(2000)}),allday:z.boolean(),tags:z.array(z.string().max(100)).max(50)};
const newValues=z.strictObject({...fields,description:fields.description.optional(),location:fields.location.optional(),allday:fields.allday.optional(),tags:fields.tags.optional()});
const patchValues=z.strictObject(fields).partial().refine(v=>Object.keys(v).length>0,"At least one change required");
const schemas={
 icevent_private_get_event:z.strictObject({calendar:id,id}),
 icevent_private_create_event:z.strictObject({calendar:id,requestId,values:newValues}),
 icevent_private_update_event:z.strictObject({calendar:id,id,expectedRevision:rev,requestId,values:patchValues}),
 icevent_private_delete_event:z.strictObject({calendar:id,id,expectedRevision:rev,requestId,confirmDelete:z.literal(true)})
};
type Name=keyof typeof schemas;
const describe=(name:Name,description:string,readOnlyHint:boolean,destructiveHint:boolean)=>({name,description,inputSchema:{...z.toJSONSchema(schemas[name],{target:"draft-7"}),type:"object" as const},annotations:{readOnlyHint,destructiveHint,idempotentHint:readOnlyHint,openWorldHint:true},_meta:{securitySchemes:[{type:"oauth2",scopes:readOnlyHint?["icevent.read"]:["icevent.read","icevent.event.write"]}]}});
export const eventDetailTool=describe("icevent_private_get_event","Read one authorized ordinary (common) Event by calendar and event ID, with its current revision and writableShape. Does not read solution-specific records.",true,false);
export const eventWriteTools=[
 describe("icevent_private_create_event","Create one private non-recurring ordinary Event. Start/end are Unix seconds; provide explicit timezone and unique UUID v4 requestId. Confirm intended calendar, title and time; never retry an uncertain result automatically.",false,false),
 describe("icevent_private_update_event","Patch one private, standalone non-recurring ordinary Event. Read it first using get_event and pass its exact expectedRevision, unique UUID v4 requestId and only changed fields. Unspecified fields are preserved. Never retry automatically after uncertain results.",false,true),
 describe("icevent_private_delete_event","Permanently delete one private standalone non-recurring ordinary Event. Read event and show calendar, ID, title and time to user; require explicit confirmation before calling. Provide its exact expectedRevision, confirmDelete true and a unique UUID v4 requestId. Never delete an Activity, Appointment, Tour, public or recurring Event.",false,true)
];
export const isEventWriteTool=(name:string)=>eventWriteTools.some(t=>t.name===name);
export function eventArguments(name:string,args:unknown){
 if(!Object.hasOwn(schemas,name))throw Error("Unknown event tool");
 if(Buffer.byteLength(JSON.stringify(args))>65536)throw Error("Event request too large");
 const parsed=schemas[name as Name].parse(args);
 return parsed;
}
