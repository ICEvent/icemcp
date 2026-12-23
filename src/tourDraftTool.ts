import {z} from "zod";
import {tourDraftSchema,validateTourDraft} from "./tourDraft.js";

const request=z.strictObject({draft:tourDraftSchema});
export const validateDraftTool={
 name:"icevent_private_validate_tour_draft",
 description:"Validate an unsaved Tour Draft v1 extracted from Excel/Word/PDF/messages by the host agent. Returns errors and warnings; missing values must remain null. Pure validation only: no calendar access, upload, proposal or write. Valid does not mean authorized or ready to save.",
 inputSchema:{...z.toJSONSchema(request,{target:"draft-7"}),type:"object" as const},
 annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}
};
export function validateDraftRequest(args:unknown){
 if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).length!==1||!Object.hasOwn(args,"draft"))throw Error("Invalid draft request");
 // Bound the request before collecting a potentially large set of validation issues.
 if(Buffer.byteLength(JSON.stringify(args))>2*1024*1024)throw Error("Draft too large");
 return {status:"unsaved_validation",...validateTourDraft((args as {draft:unknown}).draft),requiresConfirmation:true};
}
