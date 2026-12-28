// Only authenticated server calls may resolve the separate approval.
type Approval={permission:string;approvalId:string};
export const approvalsOf=(value?:Approval|Approval[])=>value?[value].flat():[];
export async function lookupBusiness(issuer:string,key:string,token:string,fetcher=fetch){
 try{
  const response=await fetcher(issuer+"/internal/read",{
   method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000),
   headers:{authorization:"Bearer "+token,"x-iceauth-service-key":key,"x-iceauth-business-lookup":"1","content-type":"application/json"},body:"{}"
  });
  if(!response.ok)return;
  const {approval}=await response.json() as {approval?:Approval|Approval[]};
  const list=approvalsOf(approval);
  if(list.length&&list.length<=8&&new Set(list.map(a=>a.permission)).size===list.length&&
     new Set(list.map(a=>a.approvalId)).size===list.length&&list.every(approval=>["icevent.todo.manage","icevent.event.write","icevent.todo.comment.write","icevent.expense.create","icevent.finance.manage","icevent.note.manage","icevent.contact.manage","icevent.asset.manage","icevent.schedule.manage"].includes(approval.permission)&&
     typeof approval.approvalId==="string"&&/^[A-Za-z0-9_-]{43}$/.test(approval.approvalId)))return approval;
 }catch{ /* Lookup failure never grants access. */ }
}
