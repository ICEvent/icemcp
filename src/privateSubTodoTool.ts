import {z} from "zod";
import {Principal} from "@icp-sdk/core/principal";
const id=z.string().regex(/^(0|[1-9][0-9]{0,19})$/);
const schema=z.strictObject({
 calendar:z.string().regex(/^[1-9][0-9]{0,19}$/),parentTodoId:z.string().regex(/^[1-9][0-9]{0,19}$/),
 requestId:z.string().regex(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/),
 expectedParentTitle:z.string().max(8000),expectedParentStatus:z.enum(["new","progress"]),title:z.string().max(300),description:z.string().max(4000),
 assignee:z.string().max(128),dueDate:id,priority:z.enum(["low","medium","high"])
}).refine(q=>{
 try{return !!q.title.trim()&&!!q.expectedParentTitle.trim()&&Buffer.byteLength(q.title)<=300&&Buffer.byteLength(q.description)<=4000&&Buffer.byteLength(q.expectedParentTitle)<=8000&&q.assignee!=="2vxsx-fae"&&Principal.fromText(q.assignee).toText()===q.assignee&&BigInt(q.dueDate)<=253402300799n}catch{return false}
});
export const privateSubTodoTool={
 name:"icevent_private_create_private_sub_todo",
 description:"Create one private ordinary subtask under an existing nonzero Todo. Read the parent and Calendar members first, use exact current parent title/status, verified member principal, explicit operator request, and a fresh lowercase UUID v4 for each distinct task. dueDate is Unix seconds (0 means no due date). Native parent/read/update/create and assignee membership checks apply. No root creation, edits, reassignment or public tasks. Never retry automatically if outcome uncertain; list children.",
 annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:true},
 _meta:{securitySchemes:[{type:"oauth2",scopes:["icevent.read","icevent.todo.subtask.write"]}]},
 inputSchema:{...z.toJSONSchema(schema,{target:"draft-7"}),type:"object" as const}
};
export const privateSubTodoArguments=(input:unknown)=>schema.parse(input);
