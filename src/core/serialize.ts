import { Principal } from "@icp-sdk/core/principal";

// Helper: serialize IC values (BigInt, Principal, Uint8Array, Optional) to plain JS
export function serialize(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (value instanceof Principal) {
    return value.toText();
  }
  if (value instanceof Uint8Array || Buffer.isBuffer(value)) {
    return Array.from(value as Uint8Array);
  }
  if (Array.isArray(value)) {
    return value.map(serialize);
  }
  if (typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      Object.defineProperty(result, k, { value: serialize(v), enumerable: true, writable: true, configurable: true });
    }
    return result;
  }
  return value;
}

export function toText(value: unknown): string {
  return JSON.stringify(serialize(value), null, 2);
}

