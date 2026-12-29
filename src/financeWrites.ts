import {z} from "zod";
export const financePermission="icevent.finance.manage";
const cents=z.number().int().min(0).max(99999999999);
const label=z.string().trim().min(1).max(160);
const date=z.iso.date().regex(/^20/);
const base={calendar:z.string().regex(/^[1-9][0-9]{0,19}$/),date,payer:label,payee:label,
 currency:z.enum(["CAD","USD"]),total:cents.min(1),reference:label.max(64),confirmed:z.literal(true),requestId:z.uuidv4().lowercase()};
const description=label.max(500);
const definitions=[
 ["finance_operation_status","Check an earlier financial request by its original requestId. A missing or uncertain result does not authorize another submission.",z.strictObject({calendar:base.calendar,requestId:base.requestId})],
 ["create_invoice_draft","Create one single-line draft invoice. Payer is recipient and payee is issuer. Confirm quantity × unitPrice + tax = total and dueDate. No issue or delivery.",
  z.strictObject({...base,description,quantity:z.number().int().min(1).max(100000),unitPrice:cents,kind:z.enum(["product","service","fee"]),tax:cents,dueDate:date})],
 ["create_voucher","Immediately issue a standalone unpaid service voucher. Reference is voucher number. Require exact tax lines with country code, taxable cents, amount cents and ratePpm (5% = 50000). Use [] for no tax.",
  z.strictObject({...base,description,subtotal:cents,tax:cents,taxLines:z.array(z.strictObject({code:label.max(32),country:z.string().regex(/^[A-Z]{2}$/),ratePpm:cents.max(1000000),taxable:cents,amount:cents})).max(12)})],
 ["record_payment","Record a full payment already made against an unpaid issued invoice (received) or posted expense (paid). Read source detail first and verify both parties, amount, method and evidence. Never transfer funds.",
  z.strictObject({...base,source:z.enum(["invoice","expense"]),sourceId:label,method:z.enum(["cash","creditcard","cheque","etransfer"])})]
] as const;
const prefix="icevent_private_";
export const financeTools=definitions.map(([operation,description,schema])=>({
 name:prefix+operation,description:operation==="finance_operation_status"?description:description+" Verify no duplicate. Present calendar, parties, date, reference and all amounts for explicit user confirmation before writing. Integer cents, YYYY-MM-DD, unique reference, fresh lowercase UUID v4. No card details. Never automatically retry uncertain writes.",
 annotations:{readOnlyHint:operation==="finance_operation_status",destructiveHint:["create_voucher","record_payment"].includes(operation),idempotentHint:operation==="finance_operation_status",openWorldHint:false},
 inputSchema:{...z.toJSONSchema(schema,{target:"draft-7"}),type:"object" as const}
}));
export function financeArguments(name:string,args:unknown){
 const def=definitions.find(([operation])=>name===prefix+operation);
 if(!def)throw Error("Unknown operation");
 if(def[0]==="finance_operation_status")return def[2].parse(args);
 const c=def[2].parse(args);
 if("quantity" in c&&(c.quantity*c.unitPrice+c.tax!==c.total||c.date>c.dueDate))throw Error("Check invoice");
 if("subtotal" in c&&(c.subtotal+c.tax!==c.total||c.taxLines.reduce((s,l)=>s+l.amount,0)!==c.tax))throw Error("Check voucher");
 if("source" in c&&c.source==="expense"&&!/^[1-9]\d{0,19}$/.test(c.sourceId))throw Error("Check source");
 return c;
}
