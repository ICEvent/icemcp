export const businessPermissions=["icevent.todo.manage","icevent.event.write","icevent.todo.comment.write","icevent.expense.create","icevent.finance.manage","icevent.note.manage","icevent.contact.manage","icevent.asset.manage","icevent.schedule.manage"] as const;
// Only authenticated server calls may resolve the separate approval.
type Approval={permission:string;approvalId:string};
export const approvalsOf=(value?:Approval|Approval[])=>value?[value].flat():[];
export async function lookupBusiness(issuer:string,key:string,token:string,fetcher=fetch,strict=false,deadline=Date.now()+5000){
 try{
  const remaining=Math.min(5000,deadline-Date.now());
  if(remaining<=0)throw Error("AUTH_UNAVAILABLE");
  const response=await fetcher(issuer+"/internal/read",{
   method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(remaining),
   headers:{authorization:"Bearer "+token,"x-iceauth-service-key":key,"x-iceauth-business-lookup":"1","content-type":"application/json"},body:"{}"
  });
  if(!response.ok)throw Error("AUTH_UNAVAILABLE");
  const {approval}=await response.json() as {approval?:Approval|Approval[]};
  if(approval===null)return;
  const list=approvalsOf(approval);
  if(list.length&&list.length<=8&&new Set(list.map(a=>a.permission)).size===list.length&&
     new Set(list.map(a=>a.approvalId)).size===list.length&&list.every(approval=>businessPermissions.some(p=>p===approval.permission)&&
     typeof approval.approvalId==="string"&&/^[A-Za-z0-9_-]{43}$/.test(approval.approvalId)))return approval;
 }catch{ /* Never expose provider errors. */ }
 if(strict)throw Error("AUTH_UNAVAILABLE");
}
