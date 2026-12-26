// Explicit independently consented Todo-only OAuth capability.
import {z} from "zod";
const schema=z.strictObject({
 calendar:z.string().regex(/^[1-9][0-9]{0,19}$/),todoId:z.string().regex(/^(0|[1-9][0-9]{0,19})$/),
 expectedRevision:z.string().regex(/^[a-f0-9]{64}$/),status:z.enum(["progress","done"]),note:z.string().max(8000)
}).refine(q=>Buffer.byteLength(q.note)<=8000&&(q.status!=="done"||!!q.note.trim()));
export const assignedTodoProgressTool={
 name:"icevent_private_change_assigned_todo_progress",
 description:"Change only an ordinary Todo currently assigned to the authenticated identity, to in progress or completed. Read my_assigned_todo first and pass exact revision. Completion requires the user's note. Appends a progress note atomically without replacing original description. Requires separately authorized Todo-only write; never retry an uncertain result.",
 annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true},
 _meta:{securitySchemes:[{type:"oauth2",scopes:["icevent.read","icevent.todo.assignee.write"]}]},
 inputSchema:{...z.toJSONSchema(schema,{target:"draft-7"}),type:"object" as const}
};
export const assignedTodoChangeArguments=(input:unknown)=>schema.parse(input);
