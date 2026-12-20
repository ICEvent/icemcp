// Opt-in smoke test against public ICEvent data. Log no event payloads.
import assert from "node:assert/strict";
import { listPublicEvents, getPublicEvent, getRegistrationStatus } from "../dist/canisters/icevent.js";
import { toText } from "../dist/createServer.js";

const [startDate = "2026-12-20", endDate = "2027-01-20", id = "10024"] =
  process.argv.slice(2);
const rows = await listPublicEvents({ startDate, endDate });
const sample = rows.find(row => String(row.id) === id);
assert.ok(sample?.ispublic && sample.kind, "Expected public sample on the first page");
const detail = await getPublicEvent({ id });
assert.ok(toText(detail) === toText(sample), "List and detail responses differ");
console.log("Public list/detail matched", id, sample.kind);
console.log("Page kinds", rows.map(row => row.kind), "activity summaries", rows.filter(row => row.activity).length);

const capacity = await getRegistrationStatus({ id });
assert.ok(["unknown", "inactive", "full", "acceptingRequests"].includes(capacity.status));
console.log("Registration status", capacity.status, capacity.reason ?? "");
if (process.env.REQUIRE_CAPACITY === "1") assert.notEqual(capacity.status, "unknown");
