import {z} from "zod";
const calendar=z.string().regex(/^[1-9][0-9]{0,19}$/);
export const statusInput=z.strictObject({calendar:calendar.optional()});
const eligibility=z.enum(["allowed","not_granted","role_denied","client_disabled","policy_denied","reconnect"]);
export const statusResult=z.strictObject({
 oauthScopes:z.array(z.string().regex(/^icevent\.[a-z.]+$/)).max(2),
 independentPermissions:z.array(z.enum(["icevent.todo.manage","icevent.event.write","icevent.todo.comment.write","icevent.expense.create","icevent.finance.manage","icevent.note.manage","icevent.contact.manage","icevent.asset.manage","icevent.schedule.manage"])).max(8).optional(),
 independentPermission:z.enum(["icevent.todo.manage","icevent.event.write","icevent.todo.comment.write","icevent.expense.create","icevent.finance.manage","icevent.note.manage","icevent.contact.manage","icevent.asset.manage","icevent.schedule.manage"]).nullable(),
 accessExpiresAt:z.iso.datetime(),reauthorizeBy:z.iso.datetime(),refreshIssued:z.boolean(),renewalWindowOpen:z.boolean(),
 calendarIds:z.array(calendar).max(100),readVersion:z.number().int(),
 calendar:z.strictObject({id:calendar,role:z.enum(["viewer","editor","admin"]).nullable(),
  read:z.boolean(),taskVersion:z.number().int().optional(),assetManagement:eligibility.optional(),scheduleManagement:eligibility.optional(),noteManagement:eligibility.optional(),contactManagement:eligibility.optional(),financeManagement:eligibility.optional(),expenseCreation:eligibility.optional(),commentManagement:eligibility.optional(),todoManagement:eligibility,eventManagement:eligibility}).optional()
});
export const statusTool={
 name:"icevent_private_authorization_status",
 description:"Check current session expiry, OAuth and independent business consent. Pass calendar for live role and Todo, assigned status (requires Manage Todos v3 and current assignment), subtask, private comment, Event, Notes, Contacts, Assets, Schedules and Finance eligibility. Without calendar returns session summary (and role if just one). refreshIssued means the server issued a refresh token, not that the client kept it. No write is attempted. Record-specific restrictions and client tool availability still apply.",
 annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false,idempotentHint:true},
 _meta:{securitySchemes:[{type:"oauth2",scopes:["icevent.read"]}]},
 inputSchema:{type:"object" as const,additionalProperties:false,properties:{calendar:{type:"string",pattern:"^[1-9][0-9]{0,19}$"}}}
};
