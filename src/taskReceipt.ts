import {randomUUID} from "node:crypto";

export async function sendTask(
  send: () => Promise<Response>,
  verify: (() => Promise<unknown>) | undefined,
  expected: Record<string, unknown>,
  deadline: number
) {
  const edit = typeof expected.expectedRevision === "string" && typeof expected.dueDate === "string" &&
    typeof expected.id === "string" && typeof expected.title === "string" && !!verify;
  const start = Date.now();
  const trace = randomUUID();
  function log(stage: string) {
    if (process.env.ICEAUTH_READ_DIAGNOSTICS === "true")
      console.warn(JSON.stringify({component:"task-write",trace,stage,elapsedMs:Date.now()-start}));
  }
  let stage = "transport";
  let uncertain = true;
  try {
    const response = await send();
    if (!response.ok) {
      stage = "http_" + response.status;
      uncertain = response.status >= 500 || response.status === 408;
      throw Error();
    }
    stage = "response";
    const data = await response.json();
    if (!data || typeof data !== "object" || !Object.hasOwn(data,"result") || !("result" in data) || data.result == null) throw Error();
    if (edit && typeof data.result === "object" && "status" in data.result && data.result.status === "unconfirmed")
      throw Error("Unconfirmed edit");
    return data.result;
  } catch (error) {
    log(error instanceof Error && error.name === "TimeoutError" ? "timeout" : stage);
    if (uncertain && verify && deadline - Date.now() >= 1000) {
      try {
        const row = await verify() as Record<string,unknown>;
        if (edit && matchesEdit(row, expected)) {
          log("edit_observed");
          return editObservation(expected, true);
        }
        const status = row?.status;
        const target = expected.status;
        if (typeof target === "string" && typeof expected.id === "string" &&
            row.calendar === expected.calendar && row.id === expected.id &&
            row.todo === expected.expectedTitle && status && typeof status === "object" &&
            Object.keys(status).length === 1 && Object.hasOwn(status,target) &&
            (status as Record<string,unknown>)[target] === null) {
          log("state_observed");
          return {writeReceipt:"unknown",observedStatus:target,id:row.id,calendar:row.calendar,
            message:"Requested state observed. Authorship and side effects unverified. Do not retry."};
        }
      } catch { log("verification_failed"); }
    }
    if (edit && uncertain) return editObservation(expected, false);
    throw Error("Unavailable");
  }
}

function variant(value: unknown, tag: unknown) {
  return typeof tag === "string" && !!value && typeof value === "object" &&
    !Array.isArray(value) && Object.keys(value).length === 1 && Object.hasOwn(value, tag) &&
    (value as Record<string, unknown>)[tag] === null;
}

function matchesEdit(row: Record<string, unknown>, command: Record<string, unknown>) {
  return row?.calendar === command.calendar && row.id === command.id &&
    row.ispublic === false && row.assignee === "" && variant(row.ttype,"task") &&
    row.todo === command.title && row.description === command.description &&
    row.duedate === command.dueDate && variant(row.priority,command.priority) &&
    variant(row.status,command.expectedStatus);
}

function editObservation(command: Record<string, unknown>, observed: boolean) {
  return {
    status: observed ? "observed" : "unconfirmed",
    writeReceipt: "unknown", retryAutomatically: false,
    calendar: command.calendar, todoId: command.id, requestId: command.requestId,
    ...(observed ? {observedDueDate:command.dueDate} : {}),
    message: observed
      ? "Requested fields observed. Write attribution is unknown. Do not retry."
      : "Edit unconfirmed. Check get_todo before any further action. Do not automatically retry."
  };
}
