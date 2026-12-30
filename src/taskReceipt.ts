import {randomUUID} from "node:crypto";

export async function sendTask(
  send: () => Promise<Response>,
  verify: (() => Promise<unknown>) | undefined,
  expected: Record<string, unknown>,
  deadline: number
) {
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
    return data.result;
  } catch (error) {
    log(error instanceof Error && error.name === "TimeoutError" ? "timeout" : stage);
    if (uncertain && verify && deadline - Date.now() >= 1000) {
      try {
        const row = await verify() as Record<string,unknown>;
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
    throw Error("Unavailable");
  }
}
