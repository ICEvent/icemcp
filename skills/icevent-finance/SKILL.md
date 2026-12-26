---
name: icevent-finance
description: Query and analyze authorized ICEvent Ledger V2 invoices, expenses, tax details, invoice payment history and monthly financial summaries; prepare a private printable invoice copy without making changes.
---

# ICEvent Finance — read-only

Discover the user's authorized calendar with the calendar discovery tool. Ask for clarification if multiple calendars match. Use only the selected, explicitly authorized calendar; never pass calendar 0, enumerate IDs, bypass authorization, or use a shared/access-key route.

## Tools

| Tool | Inputs besides calendar |
| --- | --- |
| icevent_private_invoices | start, end; optional page, currency, lifecycle, paymentStatus, query, planKind and planId |
| icevent_private_invoice | invoiceId |
| icevent_private_invoice_detail | invoiceId |
| icevent_private_invoice_print | invoiceId |
| icevent_private_invoice_payments | invoiceId |
| icevent_private_expenses | start, end; optional page, currency, lifecycle, paymentStatus, code, payeeCode, planKind and planId |
| icevent_private_expense | id |
| icevent_private_expense_detail | id |
| icevent_private_payment | id |
| icevent_private_finance_report | start, end |
| icevent_private_finance_followup_review | kind (receivable/payable), start, end, asOf, horizonDays (7/30); optional page, offset |

All IDs and date/page parameters are strings. Invoice ID is opaque text, not a number. Query dates as UTC Unix seconds, start inclusive/end exclusive; translate the user's chosen local timezone before query. Date span max 366 days. Page 0 maps to Ledger native page 1; read subsequent pages until an empty page, disclose incomplete scans. planKind must be event or todo and requires planId. Invoice lifecycle: draft, issued, voided; payment status: unpaid, partial, paid, overpaid, refunded. Expense lifecycle: draft, posted, voided; payment status: unpaid, secured, paid, refunded.

## Invoice printing
1. Search or identify the correct invoice in the calendar; if ambiguous ask.
2. Request invoice_print. It returns escaped, self-contained HTML including recorded party fields, items, tax and totals, status, payment terms and note. Legacy records retain recorded floating-point amounts separately.
3. Save the HTML to a private local file or use the invoice_detail response to produce a private printable PDF with recorded values. The user can print or save as PDF. Preserve draft/void markings and missing values; never issue, edit, email, upload publicly or claim a physical print job completed.
4. Invoice payment history is a separate read; it is not a balance or proof of settlement. Print data includes private customer information; never send to unrelated services.

## Reports
- Use finance_report for dates such as a month, quarter or year. Include only issued invoice totals by invoiceDate and posted expense totals by effectiveAt. Monthly buckets are UTC. If the user asks for local-month buckets, clarify they differ.
- Group exact integer minor units by currency and decimals. Display null as not recorded, not zero. Do not combine currencies or scales, round through a JS number, double count legacy values, infer missing currency, or call gross invoice totals revenue recognized, profit, cash flow, receivables, or tax liability.
- Exclusions and record counts are part of the result. The tool returns no partial totals if safety limit is reached; use shorter intervals and label separately. A successful scan covers only caller-visible records, is not atomic, and empty results do not prove no activity.
- Never treat recorded invoice total times payment status as actual payment amount; use verified linked payment records where needed. Native Ledger ACL remains authoritative.
- All capabilities are read-only. Do not call create, recordPayment, transition, issue, void, delete, approve, settle, email or mutation tools. No external transfer unless specifically requested and permitted.

## Daily financial follow-ups (MVP)
- For receivables and payables, call finance_followup_review separately with the user's selected Calendar, record-date range, current UTC evaluation time and 7/30-day horizon. Scan older record-date windows too when looking for old overdue invoices. Follow nextPage/nextOffset until null; deduplicate IDs between non-atomic pages and disclose missing or capped records.
- For issued invoices, the tool deducts verified linked settled amounts from the canonical recorded total in the exact currency/scale. Legacy, inconsistent, inaccessible or over-cap records have unknown balances. Pending/secured payments are not deducted and must be checked before customer contact. asOf is a due-date comparison only, not a historical balance.
- For posted expenses, review unpaid/secured/refunded status. Ledger has no expense dueAt and no verified payable balance in this projection; never infer either from effectiveAt or recordedTotal.
- Convert findings to an unsaved prioritized checklist with record IDs. Do not save Todos, send reminders, contact customers/suppliers, create invoices or record payments. Invoice printing remains a private HTML/PDF workflow.

For a combined daily operator review, run Tour V2 follow-up for upcoming departures and both receivable/payable financial scans for the same authorized Calendar. Consolidate findings by source record, report unavailable or unknown coverage separately, and put overdue/due-soon verified receivables ahead of routine checks. Do not assume a calendar expense belongs to a particular Tour without a verified source link. The isolated Finance approval pilot is not an MCP write tool; never claim reminders have been saved through MCP.
