import {z} from "zod";

const id=z.string().regex(/^[1-9][0-9]{0,19}$/);
const status=z.enum(["new","progress","done"]);
const title=z.string().min(1).max(300);
const base={calendar:id,requestId:z.string().regex(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/),confirmed:z.literal(true)};
const fields={title,description:z.string().max(4000),priority:z.enum(["low","medium","high"]),dueDate:z.string().regex(/^(0|[1-9][0-9]{0,11})$/)};
const existing={...base,id,expectedTitle:title,expectedStatus:status};
const definitions=[
 ["create_todo_with_subs","Create one private unassigned task and 0–25 children. Check calendar_todos first. Duplicate root titles are blocked.",z.strictObject({...base,...fields,subs:z.array(title).max(25)})],
 ["update_todo","Replace title, description, priority and due date of your own private unassigned ordinary task. Read get_todo first and preserve unchanged values.",z.strictObject({...existing,...fields})],
 ["change_todo_status","Change status of your own private unassigned ordinary task. Read get_todo first.",z.strictObject({...existing,status})]
] as const;
const prefix="icevent_private_";
export const taskTools=definitions.map(([operation,description,schema])=>({
 name:prefix+operation,
 description:description+" Only after explicit user approval of the fields. Use a fresh lowercase UUID v4 per action, Unix seconds (0 for no deadline), and exact current title/status for edits. Never retry uncertain writes automatically.",
 annotations:{readOnlyHint:false,destructiveHint:operation!=="create_todo_with_subs",idempotentHint:false,openWorldHint:false},
 _meta:{securitySchemes:[{type:"oauth2",scopes:["icevent.read","icevent.todo.manage"]}]},
 inputSchema:{...z.toJSONSchema(schema,{target:"draft-7"}),type:"object" as const}
}));
export function taskArguments(name:string,args:unknown){
 const def=definitions.find(([op])=>prefix+op===name);
 if(!def)throw Error("Unknown task operation");
 const command=def[2].parse(args);
 if("title" in command&&(!command.title.trim()||BigInt(command.dueDate)>253402300799n))throw Error("Invalid fields");
 return command;
}
