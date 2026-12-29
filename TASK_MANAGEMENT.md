# Private task management

Deploy the matching ICEAuth version first. Both releases default to disabled. Use a registered OAuth reader. To support arbitrary user-selected calendars, set ICEAUTH_CALENDAR_POLICY=selected and ICEVENT_CALENDAR_POLICY=selected. This affects task management and ordinary event writes only. Without this setting the original per-feature calendar limits apply. The configured client may request icevent.todo.manage alongside icevent.read with fresh consent. Configure ICEAUTH_TASK_WRITE_ENABLED=true, ICEAUTH_TASK_WRITE_CLIENT_ID and ICEAUTH_TASK_WRITE_CALENDAR. Configure matching ICEVENT_TASK_WRITE_ENABLED=true, ICEVENT_TASK_WRITE_CLIENT_ID and ICEVENT_TASK_WRITE_CALENDAR in icemcp. Retain existing remote read, token, issuer, service and delegation settings. Disable either flag to stop new writes.

Refresh tool discovery and reconnect to select any combination of Manage Todos, Manage Comments and Manage Events. All three start unchecked. Multi-select creates separate approvals bound to one read-only OAuth grant and the same calendar list. Changing the selection resets confirmation. Every target must appear in the signed grant and pass live authorization. A read-only OAuth request cannot be upgraded by editing the consent form. Check editor/admin membership and the native calendar capabilities. The existing subtask and assignee grants cannot authorize management.

1. Inspect icevent_private_calendar_todos for new, progress and done. Review matches via icevent_private_get_todo.
2. Present calendar, title, description, priority, due date and children for explicit confirmation. Use one icevent_private_create_todo_with_subs per group. Send confirmed=true only after approval. This flag records caller intent and is not a signed business approval. Use a distinct UUID v4 for each operation.
3. Only saved indicates verified success. Record todoId and subTodoIds. On duplicate, conflict, timeout or unconfirmed, re-read before any operator decision. Never retry automatically. Active claims in the existing ICP grant store last 15 minutes. Name checks cover visible root tasks, capped at 40 pages per status. No guarantee against concurrent edits from another application.
4. For icevent_private_update_todo and icevent_private_change_todo_status pass the latest expectedTitle and expectedStatus. For update_todo also copy revision from get_todo into expectedRevision. On conflict read the current task again and review changes before resubmitting. Only private unassigned ordinary tasks owned by the caller with zero bounty are eligible. Existing native updates do not support atomic compare-and-set. No deletes, delegated assignments or changes to tour records.

## Independent business consent

When the client requests only icevent.read, ICEAuth may offer one separate permission registered for that client and enabled by the deployment. It defaults to none. The operator selects calendars and confirms the action summary. Changing a calendar or permission clears confirmation. The OAuth code and token remain read-only. A separately stored, expiring approval binds the exact user, client, audience, connection and calendar list. Revoking the parent grant invalidates it. The service-to-service lookup returns a proof to the MCP backend only. Every write verifies the proof, active grant, operation family, membership and live permissions. No approval transfers to a new session. This is a session authorization for up to 15 minutes, not a signature on individual mutations.

## Private authorization diagnostics

Deploy the matching ICEAuth renewal and status endpoint first. Refresh the client tool list and reconnect older grants. Call icevent_private_authorization_status with an empty object for session details or with a calendar ID string for live role and management checks. For example, use {"calendar":"682"} only if that calendar belongs to the grant.

Check canManageTodos and canManageEvents alongside the calendar decision and the MCP write flags for this connection. Individual records still have their own restrictions. This check cannot see the client's cached tools or stored tokens. refreshIssued reports server issuance only. Reauthorize at reauthorizeBy or earlier if the client cannot refresh. Expired sessions cannot call this authenticated tool.

## Private Todo comments and existing parents

Manage Todos covers private task creation, permitted edits and status changes. Fresh task version 2 consent also covers new children under existing tasks with native membership checks. Earlier grants need a new consent for that operation. The standalone subtask scope remains supported.

Manage Comments independently gates listing and appending private Todo comments. Neither operation edits the task description. Keep the comment module enabled on both services with ICEAUTH_TODO_COMMENT_ENABLED=true and ICEVENT_TODO_COMMENT_ENABLED=true. Set ICEAUTH_TODO_COMMENT_CLIENT_ID and ICEVENT_TODO_COMMENT_CLIENT_ID to the same registered client with icevent.todo.comment.write in its ICEAUTH_CLIENTS scopes. Use selected calendar policy on both services or set the corresponding TODO_COMMENT_CALENDAR values. Client registration alone never grants comment access. Public calendar comments are unchanged.

## Coordinated release

Upgrade the Agent and ICEvent canisters first. Check the deployed Candid for financeReserve, financeFinish, financeLookup, mutatePrivateTodo and mutatePrivateEvent. Release ICEAuth and ICEMCP together, then refresh tool discovery. Old task clients that omit expectedRevision cannot edit until updated. Keep the native state on upgrade.

A financial request uses a fresh UUID. Under Manage Finance use icevent_private_finance_operation_status with the original calendar and requestId to look up your receipt. A missing, pending or uncertain result needs ledger reconciliation before another attempt. A definite rejection releases the business reference but retains the original request ID. The journal covers requests made after migration. Historical documents must still be checked in the ledger.

During refresh, missing membership can reduce the calendar list. Restoring access requires new consent. A temporary approval service outage is reported as AUTH_UNAVAILABLE. Do not reconnect or repeat a write solely on that signal.
