import {z} from "zod";

const id=z.string().regex(/^[1-9][0-9]{0,19}$/);
const status=z.enum(["new","progress","done"]);
const title=z.string().min(1).max(300);
const base={calendar:id,requestId:z.string().regex(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/),confirmed:z.literal(true)};
const fields={title,description:z.string().max(4000),priority:z.enum(["low","medium","high"]),dueDate:z.string().regex(/^(0|[1-9][0-9]{0,11})$/)};
const existing={...base,id,expectedTitle:title,expectedStatus:status};
const definitions=[
 ["create_todo_with_subs","Create one private unassigned task and 0–25 children. Check calendar_todos first. Active duplicate root titles are blocked. Due date is Unix seconds or 0.",z.strictObject({...base,...fields,subs:z.array(title).max(25)})],
 ["update_todo","Replace title, description, priority and due date of your own private unassigned ordinary task. Read get_todo first, copy revision to expectedRevision and preserve unchanged values. Due date is Unix seconds or 0.",z.strictObject({...existing,...fields,expectedRevision:z.string().regex(/^[a-f0-9]{64}$/)})],
 ["change_todo_status","Read get_todo first. For your own unassigned private task omit assigned. For a private ordinary task assigned to you set assigned=true (Manage Todos v3, canUpdateAssignedStatus). Start authorized work with new to progress. Completion requires explicit user confirmation and completionNote for assigned tasks. Status changes preserve the description. Post authorized progress and completion reports separately in the private Todo thread with Manage Comments and verify by reading it.",z.strictObject({...existing,status,assigned:z.literal(true).optional(),completionNote:z.string().trim().min(1).max(2000).optional()})]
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
 if("status" in command){
  if(command.assigned){
   if(command.status==="done"){
    if(command.expectedStatus!=="progress"||!command.completionNote||Buffer.byteLength(command.completionNote)>2000)throw Error("Completion requires in-progress status and a completion note");
   }else if(command.status!=="progress"||command.expectedStatus!=="new"||command.completionNote!==undefined)throw Error("Invalid transition");
  }else if(command.completionNote!==undefined)throw Error("Unexpected note");
 }
 return command;
}

const deadlineInput=z.strictObject({
 ...base,id,expectedRevision:z.string().regex(/^[a-f0-9]{64}$/),dueDate:fields.dueDate
});
export const deadlineTool={
 ...taskTools.find(tool=>tool.name===prefix+"update_todo")!,
 name:prefix+"set_todo_due_date",
 description:"Change only the deadline on your private unassigned open task. Read get_todo first and copy revision to expectedRevision. Only after explicit user approval. Use Unix seconds (0 clears) and a fresh lowercase UUID v4. Never retry uncertain writes. Read back with get_todo.",
 inputSchema:{...z.toJSONSchema(deadlineInput,{target:"draft-7"}),type:"object" as const}
};
export function parseDeadline(args:unknown){
 const input=deadlineInput.parse(args);
 if(BigInt(input.dueDate)>253402300799n)throw Error("Invalid deadline");
 return input;
}
const openTask=z.object({
 calendar:id,id,revision:deadlineInput.shape.expectedRevision,todo:title,
 description:fields.description,priority:z.union([
  z.strictObject({low:z.null()}),z.strictObject({medium:z.null()}),z.strictObject({high:z.null()})
 ]),status:z.union([z.strictObject({new:z.null()}),z.strictObject({progress:z.null()})]),
 ispublic:z.literal(false),assignee:z.literal(""),ttype:z.strictObject({task:z.null()})
});
export function deadlineUpdate(input:ReturnType<typeof parseDeadline>,value:unknown){
 const row=openTask.parse(value);
 if(row.calendar!==input.calendar||row.id!==input.id||row.revision!==input.expectedRevision)
  throw Error("Conflict");
 return taskArguments(prefix+"update_todo",{
  ...input,title:row.todo,expectedTitle:row.todo,description:row.description,
  priority:Object.keys(row.priority)[0],expectedStatus:Object.keys(row.status)[0]
 });
}
