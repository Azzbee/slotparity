/** Purely local reconciliation of one intended appointment per call. */
export type Status =
  | "matched"
  | "missing"
  | "duplicate"
  | "shifted"
  | "cancelled"
  | "unexpected"
  | "orphan"
  | "uncertain";

export type AuditRow = {
  callId: string;
  status: Status;
  promised: string;
  eventIds: string[];
  actual: string[];
  reason: string;
  next: string;
};

export type AuditResult = {
  rows: AuditRow[];
  counts: Record<Status, number>;
  calls: number;
  events: number;
};

type Call = {
  outcome: "booked" | "not_booked" | "unknown";
  promised: string;
  instant: string;
};

type Appointment = {
  id: string;
  status: "confirmed" | "cancelled" | "tentative";
  starts: string;
  instant: string;
};

type Source = "Calls" | "Calendar";
type Finding = Pick<AuditRow, "status" | "reason" | "next">;

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 25_000;
const HEADER = {
  Calls: ["call_id", "outcome", "promised_at"],
  Calendar: ["call_id", "event_id", "status", "starts_at"],
} as const;

// Error messages are independent of the file contents, even on a wrong-file upload.
function invalid(source: Source, line: number, message: string): never {
  throw new Error(`${source} CSV, line ${line}: ${message}`);
}

/**
 * One physical line per record. Accept standard escaped quotes but no multiline
 * fields: none of the allowed values can contain a line break. Reject extra
 * columns, empty lines, ragged records, and characters after a closing quote.
 */
function fieldsFor(source: Source, line: number, record: string): string[] {
  const fields: string[] = [];
  let pos = 0;
  for (;;) {
    let value = "";
    if (record[pos] === '"') {
      pos++;
      for (;;) {
        const quote = record.indexOf('"', pos);
        if (quote === -1)
          invalid(source, line, "Unclosed quote or multiline field.");
        value += record.slice(pos, quote);
        pos = quote + 1;
        if (record[pos] !== '"') break;
        value += '"';
        pos++;
      }
      if (pos < record.length && record[pos] !== ",") {
        invalid(source, line, "Unexpected character after a closing quote.");
      }
    } else {
      const start = pos;
      while (pos < record.length && record[pos] !== ",") {
        if (record[pos] === '"')
          invalid(source, line, "Quote inside an unquoted field.");
        pos++;
      }
      value = record.slice(start, pos);
    }
    fields.push(value);
    if (pos === record.length) break;
    pos++;
  }
  return fields;
}

function readCsv(
  source: Source,
  input: string,
  visit: (fields: string[], line: number) => void,
): number {
  const header = HEADER[source];
  if (typeof input !== "string") throw new Error(`${source} CSV must be text.`);
  if (
    input.length > MAX_BYTES ||
    new TextEncoder().encode(input).byteLength > MAX_BYTES
  ) {
    throw new Error(`${source} CSV exceeds 5 MiB. Use a smaller export.`);
  }
  let start = input.startsWith("\uFEFF") ? 1 : 0;
  let line = 0;
  while (start < input.length) {
    line++;
    if (line > MAX_ROWS + 1)
      invalid(source, line, "Limit of 25,000 data rows exceeded.");
    const lf = input.indexOf("\n", start);
    const end = lf === -1 ? input.length : lf - Number(input[lf - 1] === "\r");
    // Even a fully quoted row with two maximum-length IDs fits in 320 characters.
    if (end - start > 512)
      invalid(source, line, "Row too long. Use only the template fields.");
    const record = input.slice(start, end);
    if (record === "") invalid(source, line, "Remove the blank row.");
    if (record.includes("\r"))
      invalid(source, line, "Use LF or CRLF line endings.");
    const fields = fieldsFor(source, line, record);
    if (line === 1) {
      if (
        fields.length !== header.length ||
        header.some((name, i) => fields[i] !== name)
      ) {
        invalid(
          source,
          line,
          `Expected header ${header.join(",")} in that order.`,
        );
      }
    } else {
      if (fields.length !== header.length) {
        invalid(
          source,
          line,
          `Expected exactly ${header.length} fields. Check delimiter and commas.`,
        );
      }
      visit(fields, line);
    }
    start = lf === -1 ? input.length : lf + 1;
  }
  if (line === 0) invalid(source, 1, `Missing header ${header.join(",")}.`);
  if (source === "Calls" && line === 1)
    invalid(source, 2, "Include at least one call.");
  return line - 1;
}

function checkId(
  source: Source,
  line: number,
  field: "call_id" | "event_id",
  id: string,
): void {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(id)) {
    invalid(
      source,
      line,
      `${field} must start with a letter or digit. Use 1–128 ASCII letters, digits, dots, underscores, colons or hyphens.`,
    );
  }
}

const ISO =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:\d{2})$/;

/** Separate whole seconds from fractional digits. Date.parse alone rounds away precision. */
function instant(source: Source, line: number, raw: string): string {
  const field = source === "Calls" ? "promised_at" : "starts_at";
  const match = ISO.exec(raw);
  if (!match) {
    invalid(
      source,
      line,
      `${field} needs a date, time and offset, e.g. 2026-12-15T10:00:00+01:00.`,
    );
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? "0");
  const fraction = (match[7] ?? "").padEnd(9, "0");
  const zone = match[8] ?? "";
  const local = new Date(0);
  local.setUTCFullYear(year, month - 1, day);
  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    local.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    invalid(source, line, `${field} contains an invalid date or time.`);
  }
  local.setUTCHours(hour, minute, second, 0);
  let offset = 0;
  if (zone !== "Z") {
    const h = Number(zone.slice(1, 3));
    const m = Number(zone.slice(4, 6));
    if (zone === "-00:00" || h > 14 || m > 59 || (h === 14 && m !== 0)) {
      invalid(
        source,
        line,
        `${field} requires a known offset between -14:00 and +14:00 or Z.`,
      );
    }
    offset = (zone[0] === "+" ? 1 : -1) * (h * 60 + m);
  }
  return `${local.getTime() / 1000 - offset * 60}:${fraction}`;
}

/** Rules are ordered. Each joined key receives exactly one finding. */
function classify(call: Call | undefined, events: Appointment[]): Finding {
  if (!call) {
    return {
      status: "orphan",
      reason: "Calendar records have no matching call in this export.",
      next: "Check the export window and call ID mapping before treating this as an error.",
    };
  }
  const confirmed = events.filter((event) => event.status === "confirmed");
  if (confirmed.length > 1) {
    return {
      status: "duplicate",
      reason: `${confirmed.length} confirmed events share one call ID.`,
      next: "Check for a retried write or an intentional second booking before changing anything.",
    };
  }
  if (call.outcome === "unknown") {
    return {
      status: "uncertain",
      reason: "The call outcome is unknown.",
      next: "Verify what the agent promised and label the call before rerunning.",
    };
  }
  const active = confirmed[0];
  if (call.outcome === "not_booked" && active) {
    return {
      status: "unexpected",
      reason: "The call says no booking, but a confirmed event exists.",
      next: "Check for a delayed write or a later manual booking linked to this call.",
    };
  }
  if (events.some((event) => event.status === "tentative")) {
    return {
      status: "uncertain",
      reason: "A tentative event leaves the calendar outcome unresolved.",
      next: "Check whether the hold has expired or been confirmed, then export again.",
    };
  }
  if (call.outcome === "not_booked") {
    if (call.promised !== "") {
      return {
        status: "uncertain",
        reason: "A non-booking carries a promised time.",
        next: "Check the call outcome and clear the time if no appointment was promised.",
      };
    }
    return {
      status: "matched",
      reason: "No booking was promised and no active event is present.",
      next: "No action from this comparison.",
    };
  }
  if (!active) {
    if (events.length > 0) {
      return {
        status: "cancelled",
        reason: "Only cancelled events remain for this booking.",
        next: "Check for a later customer cancellation or reschedule.",
      };
    }
    return {
      status: "missing",
      reason: "No calendar record matches this booked call.",
      next: "Check the calendar scope, sync delay and booking response before rebooking.",
    };
  }
  const label =
    events.length === 1
      ? "The confirmed event"
      : `Confirmed event ${events.indexOf(active) + 1}`;
  if (active.instant !== call.instant) {
    return {
      status: "shifted",
      reason: `${label} starts at a different instant.`,
      next: "Check time zones and any later reschedule against the original promise.",
    };
  }
  return {
    status: "matched",
    reason: `${label} starts at the promised instant.`,
    next: "No action from this comparison.",
  };
}

export function audit(callsCsv: string, calendarCsv: string): AuditResult {
  const callsById = new Map<string, Call>();
  const calendarByCall = new Map<string, Appointment[]>();
  const eventIds = new Set<string>();

  const calls = readCsv(
    "Calls",
    callsCsv,
    ([id = "", outcome, promised = ""], line) => {
      checkId("Calls", line, "call_id", id);
      if (callsById.has(id))
        invalid("Calls", line, "Repeated call_id. Keep one row per call.");
      if (
        outcome !== "booked" &&
        outcome !== "not_booked" &&
        outcome !== "unknown"
      ) {
        invalid(
          "Calls",
          line,
          "outcome must be booked, not_booked or unknown.",
        );
      }
      if (outcome === "booked" && !promised) {
        invalid("Calls", line, "A booked call requires promised_at.");
      }
      callsById.set(id, {
        outcome,
        promised,
        instant: promised ? instant("Calls", line, promised) : "",
      });
    },
  );

  const events = readCsv(
    "Calendar",
    calendarCsv,
    ([callId = "", id = "", status, starts = ""], line) => {
      checkId("Calendar", line, "call_id", callId);
      checkId("Calendar", line, "event_id", id);
      if (eventIds.has(id)) {
        invalid(
          "Calendar",
          line,
          "Repeated event_id. Keep one current row per event.",
        );
      }
      if (
        status !== "confirmed" &&
        status !== "cancelled" &&
        status !== "tentative"
      ) {
        invalid(
          "Calendar",
          line,
          "status must be confirmed, cancelled or tentative.",
        );
      }
      eventIds.add(id);
      const group = calendarByCall.get(callId) ?? [];
      group.push({
        id,
        status,
        starts,
        instant: instant("Calendar", line, starts),
      });
      calendarByCall.set(callId, group);
    },
  );

  const counts: Record<Status, number> = {
    matched: 0,
    missing: 0,
    duplicate: 0,
    shifted: 0,
    cancelled: 0,
    unexpected: 0,
    orphan: 0,
    uncertain: 0,
  };
  const rows: AuditRow[] = [];
  function append(
    callId: string,
    call: Call | undefined,
    group: Appointment[],
  ): void {
    const finding = classify(call, group);
    counts[finding.status]++;
    rows.push({
      callId,
      promised: call?.promised ?? "",
      eventIds: group.map((event) => event.id),
      actual: group.map((event) => event.starts),
      ...finding,
    });
  }

  for (const [id, call] of callsById) {
    append(id, call, calendarByCall.get(id) ?? []);
    calendarByCall.delete(id);
  }
  for (const [id, group] of calendarByCall) append(id, undefined, group);
  return { rows, counts, calls, events };
}

function csvCell(value: string): string {
  // IDs are restricted on import. Guard formula prefixes again for external callers.
  const safe = /^(?:[\t\r\n]|[\s\uFEFF]*[=+@\-＝＋＠－])/u.test(value)
    ? "'" + value
    : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function toCsv(result: AuditResult): string {
  const lines = ["call_id,status,promised_at,event_ids,starts_at,reason,next"];
  for (const row of result.rows) {
    lines.push(
      [
        row.callId,
        row.status,
        row.promised,
        row.eventIds.join("|"),
        row.actual.join("|"),
        row.reason,
        row.next,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\r\n") + "\r\n";
}
