/** Shared offline browser and CLI reconciliation. No file I/O. */
import { audit, type Status } from "./audit.ts";

export const LIMIT = 10 * 1024 * 1024;
const CALL = ["callId", "site", "promisedAt"] as const;
const EVENT = [
  "callId",
  "eventId",
  "site",
  "resource",
  "status",
  "startsAt",
  "endsAt",
] as const;
type Interval = { record: number; start: bigint; end: bigint };
type BookingIssue = {
  callRecord: number | null;
  eventRecords: number[];
  status: Exclude<Status, "matched">;
};

export class InputError extends Error {}
export function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new InputError(reason);
}

function fields<T extends string>(
  raw: unknown,
  names: readonly T[],
  label: string,
): Record<T, unknown> {
  check(
    raw &&
      typeof raw === "object" &&
      !Array.isArray(raw) &&
      Object.keys(raw).length === names.length &&
      names.every((k) => Object.hasOwn(raw, k)),
    label + " requires exactly the documented fields.",
  );
  return raw as Record<T, unknown>;
}

function token(value: unknown, label: string): string {
  check(
    typeof value === "string" && /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(value),
    label + " needs an opaque token.",
  );
  return value;
}

// Retain nanoseconds and validate local calendar dates before converting offsets.
function timestamp(value: unknown, label: string) {
  const match =
    typeof value === "string" &&
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:\d{2})$/.exec(
      value,
    );
  const issue = label + " requires a valid timestamp with a known UTC offset.";
  check(match && typeof value === "string" && !value.startsWith("0000"), issue);
  const base = match[1] + ":" + (match[2] ?? "00");
  const zone = match[4]!;
  const local = Date.parse(base + "Z");
  check(
    Number.isFinite(local) &&
      new Date(local).toISOString().slice(0, 19) === base,
    issue,
  );
  check(
    zone === "Z" ||
      (zone !== "-00:00" &&
        zone.slice(1) <= "14:00" &&
        Number(zone.slice(-2)) < 60),
    issue,
  );
  const ms = Date.parse(base + zone);
  check(Number.isFinite(ms), issue);
  return {
    iso: value,
    ns: BigInt(ms) * 1_000_000n + BigInt((match[3] ?? "").padEnd(9, "0")),
  };
}

// A connected component can have O(n²) overlapping pairs. Return its members
// once, in record order. Comparing only to the previous end misses nested visits.
function clusters(resources: Map<string, Interval[]>) {
  const groups: number[][] = [];
  for (const intervals of resources.values()) {
    intervals.sort((a, b) =>
      a.start < b.start ? -1 : a.start > b.start ? 1 : a.record - b.record,
    );
    let members: number[] = [];
    let furthest = 0n;
    for (const { record, start, end } of intervals) {
      if (!members.length || start >= furthest) {
        members = [record];
        furthest = end;
      } else {
        members.push(record);
        if (members.length === 2) groups.push(members);
        if (end > furthest) furthest = end;
      }
    }
  }
  for (const group of groups) group.sort((a, b) => a - b);
  return groups.sort((a, b) => a[0]! - b[0]!);
}

export function networkAudit(text: string) {
  check(
    typeof text === "string" &&
      text.length <= LIMIT &&
      new TextEncoder().encode(text).byteLength <= LIMIT,
    "Expected JSON up to 10 MiB.",
  );
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    // Native JSON errors may contain private input.
    throw new InputError("Invalid JSON.");
  }
  const { calls, events } = fields(data, ["calls", "events"], "Manifest");
  check(
    Array.isArray(calls) && calls.length > 0 && calls.length <= 25_000,
    "Supply 1–25,000 calls.",
  );
  check(
    Array.isArray(events) && events.length <= 25_000,
    "Supply 0–25,000 events.",
  );
  // Every valid manifest has exactly this many members. A duplicate key
  // (including an escaped alias) must add a colon outside a JSON string.
  const expected =
    2 + CALL.length * calls.length + EVENT.length * events.length;
  check(
    (text.match(/"\s*:/g) ?? []).length === expected,
    "Duplicate or nested JSON field.",
  );

  const promises = new Map<string, { record: number; site: string }>();
  const records = new Map<string, number>();
  const resources = new Map<string, Interval[]>();
  const wrongSite: { callRecord: number; eventRecord: number }[] = [];
  const callLines = ["call_id,outcome,promised_at"];
  const eventLines = ["call_id,event_id,status,starts_at"];
  for (const [i, raw] of calls.entries()) {
    const label = "Call " + (i + 1);
    const row = fields(raw, CALL, label);
    const id = token(row.callId, label + " callId");
    check(!promises.has(id), label + " repeats a callId.");
    promises.set(id, { record: i + 1, site: token(row.site, label + " site") });
    callLines.push(
      [id, "booked", timestamp(row.promisedAt, label + " promisedAt").iso].join(
        ",",
      ),
    );
  }
  for (const [i, raw] of events.entries()) {
    const record = i + 1;
    const label = "Event " + record;
    const row = fields(raw, EVENT, label);
    const id = token(row.eventId, label + " eventId");
    check(!records.has(id), label + " repeats an eventId.");
    records.set(id, record);
    const callId = token(row.callId, label + " callId");
    const site = token(row.site, label + " site");
    const resource = token(row.resource, label + " resource");
    const start = timestamp(row.startsAt, label + " startsAt");
    const end = timestamp(row.endsAt, label + " endsAt");
    check(end.ns > start.ns, label + " must end after it starts.");
    const status = row.status;
    check(
      status === "confirmed" ||
        status === "cancelled" ||
        status === "tentative",
      label + " has an invalid status.",
    );
    eventLines.push([callId, id, status, start.iso].join(","));
    if (status !== "confirmed") continue;
    const call = promises.get(callId);
    if (call && site !== call.site)
      wrongSite.push({ callRecord: call.record, eventRecord: record });
    // The colon is excluded by the token grammar. A resource is site-local.
    const key = site + ":" + resource;
    const slots = resources.get(key) ?? [];
    slots.push({ record, start: start.ns, end: end.ns });
    resources.set(key, slots);
  }

  const base = audit(callLines.join("\n"), eventLines.join("\n"));
  const bookingIssues: BookingIssue[] = [];
  for (const row of base.rows) {
    if (row.status !== "matched") {
      bookingIssues.push({
        callRecord: promises.get(row.callId)?.record ?? null,
        eventRecords: row.eventIds.map((id) => records.get(id)!),
        status: row.status,
      });
    }
  }
  const overlapGroups = clusters(resources);
  return {
    calls: base.calls,
    events: base.events,
    matchedStarts: base.counts.matched,
    bookingIssues,
    wrongSite,
    overlapGroups,
    requiresReview:
      bookingIssues.length + wrongSite.length + overlapGroups.length > 0,
  };
}
