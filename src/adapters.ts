/** Offline export readers. No API clients, transcript inference or network access. */
import { audit, type AuditResult } from "./audit.ts";

export type LocalExport = { format: "csv" | "json"; text: string };
export type Summary = Pick<AuditResult, "calls" | "events" | "counts"> & {
  review: number;
};
export type ReviewEntry = {
  callRecord: string;
  eventRecords: string;
  status: Exclude<keyof Summary["counts"], "matched">;
  reason: string;
  next: string;
};
export type Comparison = {
  summary: Summary;
  reviewCsv: string;
  entries: ReviewEntry[];
};
type Row = Record<string, unknown>;
type Provider = "vapi" | "retell";
const OUTCOME = "slotparity_outcome";
const PROMISE = "slotparity_promised_at";
const CALL_HEADER = "call_id,outcome,promised_at";
const EVENT_HEADER = "call_id,event_id,status,starts_at";
export const MAX_INPUT_BYTES = 20 * 1024 * 1024;
const MAX_RECORDS = 25_000;

function invalid(where: string, issue: string): never {
  throw new Error(where + ": " + issue);
}

function asRow(value: unknown, where: string): Row {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    invalid(where, "expected a JSON object.");
  return value as Row;
}

// JSON.parse keeps the last value in a duplicate pair. Scan valid JSON once
// for duplicate member names so an earlier outcome cannot silently disappear.
function requireUniqueKeys(source: string, label: string): void {
  const keys: Set<string>[] = [];
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === "{") keys.push(new Set());
    else if (ch === "}") keys.pop();
    else if (ch === '"') {
      const first = i++;
      while (i < source.length && source[i] !== '"') {
        i += source[i] === "\\" ? 2 : 1;
      }
      let next = i + 1;
      while (/\s/.test(source[next] ?? "")) next++;
      if (source[next] !== ":") continue;
      const key: string = JSON.parse(source.slice(first, i + 1));
      const object = keys.at(-1);
      if (object?.has(key)) invalid(label, "duplicate JSON field name.");
      object?.add(key);
    }
  }
}

function readJson(input: string, label: string): unknown {
  if (
    input.length > MAX_INPUT_BYTES ||
    new TextEncoder().encode(input).length > MAX_INPUT_BYTES
  )
    invalid(label, "JSON file exceeds 20 MiB.");
  const source = input.replace(/^\uFEFF/, "");
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    // Native JSON parse errors can include the original data.
    invalid(label, "invalid JSON. Supply one object or a JSON array.");
  }
  requireUniqueKeys(source, label);
  return parsed;
}

function identifier(value: unknown, field: string, where: string): string {
  if (
    typeof value !== "string" ||
    !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(value)
  )
    invalid(
      where,
      "expected an opaque " + field + " of 1–128 supported characters.",
    );
  return value;
}

function time(value: unknown, field: string, where: string): string {
  if (typeof value !== "string" || !/^[0-9TZ.:+-]{16,35}$/.test(value))
    invalid(
      where,
      "expected " + field + " as a date and time with a UTC offset.",
    );
  // The shared audit validates the instant, offset and date after conversion.
  return value;
}

function promiseFields(id: string, fields: Row, where: string): string {
  const outcome = fields[OUTCOME];
  const promised = fields[PROMISE];
  if (!Object.hasOwn(fields, OUTCOME) || !Object.hasOwn(fields, PROMISE))
    invalid(
      where,
      "configure both slotparity_outcome and slotparity_promised_at.",
    );
  if (outcome !== "booked" && outcome !== "not_booked" && outcome !== "unknown")
    invalid(where, "slotparity_outcome must be booked, not_booked or unknown.");
  const timestamp =
    promised === "" || promised === null ? "" : time(promised, PROMISE, where);
  if (outcome === "booked" && !timestamp)
    invalid(where, "a booked call needs slotparity_promised_at.");
  return [id, outcome, timestamp].join(",");
}

function vapiRecord(payload: Row, where: string): string {
  const message = asRow(payload.message, where + " message");
  if (message.type !== "end-of-call-report")
    invalid(where, "expected Vapi end-of-call-report.");
  const source = asRow(message.call, where + " call");
  if (source.status !== undefined && source.status !== "ended")
    invalid(where, "unexpected call status on end-of-call-report.");
  const id = identifier(source.id, "message.call.id", where);
  const artifact = asRow(message.artifact, where + " artifact");
  const entries = asRow(
    artifact.structuredOutputs,
    where + " artifact.structuredOutputs",
  );
  const fields: Row = {};
  for (const raw of Object.values(entries)) {
    const item = asRow(raw, where + " structured output");
    if (item.name !== OUTCOME && item.name !== PROMISE) continue;
    if (Object.hasOwn(fields, item.name))
      invalid(where, "duplicate SlotParity output name.");
    if (!Object.hasOwn(item, "result"))
      invalid(where, "missing structured output result.");
    fields[item.name] = item.result;
  }
  return promiseFields(id, fields, where);
}

function retellRecord(payload: Row, where: string): string {
  if (payload.call_status !== "ended")
    invalid(where, "Retell requires a completed call with call_status ended.");
  const id = identifier(payload.call_id, "call_id", where);
  const analysis = asRow(payload.call_analysis, where + " call_analysis");
  return promiseFields(
    id,
    asRow(analysis.custom_analysis_data, where + " custom_analysis_data"),
    where,
  );
}

function callsCsv(text: string): string {
  const data = readJson(text, "Calls");
  const rows = Array.isArray(data) ? data : [data];
  if (!rows.length || rows.length > MAX_RECORDS)
    invalid("Calls", "supply 1–25,000 records.");
  const lines = [CALL_HEADER];
  let expected: Provider | undefined;
  for (const [i, raw] of rows.entries()) {
    const where = "Call " + (i + 1);
    const item = asRow(raw, where);
    const isVapi = Object.hasOwn(item, "message");
    const isRetell = Object.hasOwn(item, "call_id");
    if (isVapi === isRetell)
      invalid(
        where,
        "supply either a Vapi report envelope or a Retell GET call object.",
      );
    const provider = isVapi ? "vapi" : "retell";
    if (expected && expected !== provider)
      invalid(where, "use one call provider per export.");
    expected = provider;
    lines.push(isVapi ? vapiRecord(item, where) : retellRecord(item, where));
  }
  return lines.join("\n");
}

function eventRecord(value: unknown, index: number): string {
  const where = "Calendar event " + index;
  const item = asRow(value, where);
  if (item.recurringEventId !== undefined || item.recurrence !== undefined)
    invalid(
      where,
      "recurring calendars need a separate one-appointment export.",
    );
  if (
    item.status !== "confirmed" &&
    item.status !== "cancelled" &&
    item.status !== "tentative"
  )
    invalid(where, "an explicit Google Calendar event status is required.");
  const start = asRow(item.start, where + " start");
  if (start.date !== undefined)
    invalid(where, "all-day events are unsupported.");
  const props = asRow(item.extendedProperties, where + " extendedProperties");
  const privateFields = asRow(
    props.private,
    where + " extendedProperties.private",
  );
  const callId = identifier(
    privateFields.call_id,
    "extendedProperties.private.call_id",
    where,
  );
  return [
    callId,
    identifier(item.id, "event ID", where),
    item.status,
    time(start.dateTime, "start.dateTime", where),
  ].join(",");
}

function calendarCsv(text: string): string {
  const data = readJson(text, "Calendar");
  // For multiple pages the exporter records the *request* token for each response.
  const pages = Array.isArray(data)
    ? data
    : [{ pageToken: null, response: data }];
  if (!pages.length || pages.length > MAX_RECORDS)
    invalid("Calendar", "supply 1–25,000 pages.");
  let expected: string | null = null;
  const seen = new Set<string>();
  const lines = [EVENT_HEADER];
  for (const [i, raw] of pages.entries()) {
    const where = "Calendar page " + (i + 1);
    const envelope = asRow(raw, where);
    if ((i > 0 && expected === null) || envelope.pageToken !== expected)
      invalid(
        where,
        "broken page chain. Start with pageToken null and follow every nextPageToken.",
      );
    const page = asRow(envelope.response, where + " response");
    if (page.kind !== "calendar#events" || !Array.isArray(page.items))
      invalid(
        where,
        "expected a Google events.list response with kind calendar#events and items.",
      );
    if (page.items.length + lines.length - 1 > MAX_RECORDS)
      invalid(where, "more than 25,000 calendar records.");
    for (const item of page.items) lines.push(eventRecord(item, lines.length));
    const token = page.nextPageToken;
    if (token === null || token === undefined || token === "") {
      expected = null;
    } else {
      if (typeof token !== "string" || !token.trim() || seen.has(token))
        invalid(where, "invalid or repeated nextPageToken.");
      seen.add(token);
      expected = token;
    }
  }
  if (expected !== null)
    invalid(
      "Calendar",
      "incomplete pagination. Include all pages through the last nextPageToken.",
    );
  return lines.join("\n");
}

/**
 * The audit has already validated every field. Calendar records are one line
 * each, and their allowed fields contain neither embedded commas nor quotes.
 * Positions identify the source data locally without copying IDs into reports.
 */
function redactedReview(
  result: AuditResult,
  calendar: string,
): Pick<Comparison, "reviewCsv" | "entries"> {
  const entries: ReviewEntry[] = [];
  const positions = new Map<string, number>();
  const lines = calendar.split("\n");
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const id = line.split(",", 3)[1]?.replace(/^"|"$/g, "");
    if (id) positions.set(id, i);
  }
  const exportRows = ["call_record,calendar_records,status,reason,next"];
  for (const [i, row] of result.rows.entries()) {
    if (row.status === "matched") continue;
    const events = row.eventIds.map((id) => {
      const n = positions.get(id);
      if (n === undefined)
        invalid("Calendar", "could not resolve a record number.");
      return n;
    });
    const callRecord = row.status === "orphan" ? "" : String(i + 1);
    const eventRecords = events.join("|");
    entries.push({
      callRecord,
      eventRecords,
      status: row.status,
      reason: row.reason,
      next: row.next,
    });
    const data = [callRecord, eventRecords, row.status, row.reason, row.next];
    exportRows.push(
      data.map((field) => '"' + field.replaceAll('"', '""') + '"').join(","),
    );
  }
  return { entries, reviewCsv: exportRows.join("\r\n") + "\r\n" };
}

export function compareFiles(
  calls: LocalExport,
  calendar: LocalExport,
): Comparison {
  const callText = calls.format === "json" ? callsCsv(calls.text) : calls.text;
  const calendarText =
    calendar.format === "json" ? calendarCsv(calendar.text) : calendar.text;
  const { rows, counts, ...rest } = audit(callText, calendarText);
  return {
    summary: { ...rest, counts, review: rows.length - counts.matched },
    ...redactedReview({ rows, counts, ...rest }, calendarText),
  };
}
