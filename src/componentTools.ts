const nat={type:"string",pattern:"^(0|[1-9][0-9]{0,19})$"};
const statuses=["new","progress","done"];
const types=["task","issue","idea","ticket","proposal","bounty"];
const defs=[
["get_calendar","Read Calendar summary",[],[]],
["calendar_members","Read authorized Calendar members",[],[]],
["calendar_role","Read caller Calendar role",[],[]],
["calendar_todos","List Calendar todos by status",["status"],["type","page"]],
["get_todo","Read Calendar todo by ID including the revision required for editing",["id"],[]],
["sub_events","Read visible children of Calendar event",["id"],[]],
["calendar_contacts","List Calendar contacts",[],["type","page"]],
["get_contact","Read Calendar contact by ID",["id"],[]],
["calendar_notes","List Calendar notes",[],[]],
["get_note","Read Calendar note by ID",["id"],[]]
] as const;
export const componentTools=defs.map(([name,description,required,optional])=>({
name:"icevent_private_"+name,description,annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:true},
inputSchema:{type:"object" as const,additionalProperties:false,required:["calendar",...required],properties:Object.fromEntries(["calendar",...required,...optional].map(k=>[k,k==="status"?{type:"string",enum:statuses}:k==="type"&&name==="calendar_todos"?{type:"string",enum:types}:nat]))}
}));
export function validComponentField(name:string,key:string,value:string){
if(key==="status")return statuses.includes(value);
if(key==="type"&&name==="icevent_private_calendar_todos")return types.includes(value);
return /^(0|[1-9][0-9]{0,19})$/.test(value);
}

export function validComponentArguments(name:string,args:unknown){
 const schema=componentTools.find(t=>t.name===name)?.inputSchema;
 if(!schema||!args||typeof args!=="object"||Array.isArray(args))return false;
 const a=args as Record<string,unknown>;
 if(schema.required.some(k=>!Object.hasOwn(a,k)))return false;
 return Object.entries(a).every(([k,v])=>Object.hasOwn(schema.properties,k)&&typeof v==="string"&&validComponentField(name,k,v)&&(!["calendar","id"].includes(k)||v!=="0")&&(k!=="page"||BigInt(v)<=100n));
}
