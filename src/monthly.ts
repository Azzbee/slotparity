#!/usr/bin/env node
/** SlotParity monthly service. Local input, aggregate HTML on stdout. */
import { createHash } from "node:crypto";
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
  realpathSync,
} from "node:fs";
import { dirname, extname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  compareFiles,
  MAX_INPUT_BYTES,
  type LocalExport,
  type Summary,
} from "./adapters.ts";

const workflows = {
  new_appointment: "New appointments",
  workshop_booking: "Workshop bookings",
  home_visit: "Home visits",
  site_survey: "Site surveys",
  service_callout: "Service callouts",
};
const annotations = {
  baseline: "Initial scope",
  unchanged: "Same scope",
  calendar_refreshed: "Calendar refreshed",
  mapping_changed: "Field mapping changed",
  release_changed: "Agent version changed",
  routing_changed: "Booking route changed",
  coverage_changed: "Export coverage changed",
  locations_changed: "Locations changed",
  labels_changed: "Labelling rules changed",
};
type Row = Record<string, unknown>;
type Cycle = {
  number: number;
  reviewedOn: string;
  start: string;
  end: string;
  original: number;
  change: string;
  eligibleCalls: number;
  eligibleEvents: number;
  summary: Summary;
  booked: number;
  bookedMatched: number;
  callsHash: string;
  flagged: Set<string>;
  cleared: number;
  added: number;
};
type Period = {
  month: string;
  workflow: string;
  synthetic: boolean;
  cycles: Cycle[];
};

class InputError extends Error {}
function requireInput(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new InputError(reason);
}

function asRow(value: unknown, keys: string[]): Row {
  requireInput(
    value && typeof value === "object" && !Array.isArray(value),
    "Expected a manifest object.",
  );
  requireInput(
    Object.keys(value).every((key) => keys.includes(key)),
    "Unknown manifest field.",
  );
  return value as Row;
}
function asDate(value: unknown): string {
  requireInput(
    typeof value === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().slice(0, 10) === value,
    "Use valid dates in YYYY-MM-DD format.",
  );
  return value;
}
function coverage(value: unknown, actual: number): number {
  requireInput(
    typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= actual &&
      value <= 1_000_000_000,
    "Eligible totals must be whole numbers covering the supplied records.",
  );
  return value;
}

function safePath(base: string, value: unknown): string {
  requireInput(
    typeof value === "string" && value.length <= 256 && !isAbsolute(value),
    "Use a relative file path.",
  );
  let target = base;
  for (const part of value.split("/")) {
    requireInput(
      /^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(part) &&
        !part.endsWith(".") &&
        !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(part),
      "Use simple relative paths inside the project.",
    );
    target = resolve(target, part);
    requireInput(
      !lstatSync(target).isSymbolicLink(),
      "Symbolic links are unsupported.",
    );
  }
  const real = realpathSync(target);
  const local = relative(base, real);
  requireInput(
    local && !isAbsolute(local) && !/^\.\.(?:[\\/]|$)/.test(local),
    "File must stay within its source directory.",
  );
  return real;
}

function readBounded(path: string, limit: number): string {
  requireInput(lstatSync(path).isFile(), "Use a regular local file.");
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const stat = fstatSync(fd);
    requireInput(
      stat.isFile() && stat.nlink === 1,
      "Use independent regular files.",
    );
    requireInput(
      stat.size > 0 && stat.size <= limit,
      "A file is empty or exceeds its size limit.",
    );
    const buffer = Buffer.alloc(stat.size + 1);
    let count = 0;
    while (count < buffer.length) {
      const size = readSync(fd, buffer, count, buffer.length - count, null);
      if (!size) break;
      count += size;
    }
    requireInput(
      count === stat.size,
      "File changed while reading. Use a settled snapshot.",
    );
    return new TextDecoder("utf-8", { fatal: true }).decode(
      buffer.subarray(0, count),
    );
  } finally {
    closeSync(fd);
  }
}

function readExport(base: string, path: unknown): LocalExport {
  const file = safePath(base, path);
  const extension = extname(file).toLowerCase();
  requireInput(
    extension === ".csv" || extension === ".json",
    "Use CSV or JSON snapshots.",
  );
  return extension === ".csv"
    ? { format: "csv", text: readBounded(file, 5 * 1024 * 1024) }
    : { format: "json", text: readBounded(file, MAX_INPUT_BYTES) };
}

// Run only after compareFiles has checked every field, including the JSON
// envelopes and page chain. Never carry a raw key or clock time into the report.
function* keys(
  file: LocalExport,
  calendar: boolean,
): Generator<[string, string]> {
  if (file.format === "csv") {
    // Validated identifiers and outcomes cannot contain commas, quotes or newlines.
    for (const line of file.text.split("\n").slice(1)) {
      if (!line) continue;
      const [id = "", second = ""] = line.split(",", 3);
      yield [id.replaceAll('"', ""), second.replaceAll('"', "")];
    }
    return;
  }
  const data: unknown = JSON.parse(file.text);
  const records = (Array.isArray(data) ? data : [data]) as Row[];
  if (calendar) {
    for (const page of records) {
      const response = (Array.isArray(data) ? page.response : page) as {
        items: {
          id: string;
          extendedProperties: { private: { call_id: string } };
        }[];
      };
      for (const item of response.items)
        yield [item.extendedProperties.private.call_id, item.id];
    }
    return;
  }
  for (const record of records) {
    if (Object.hasOwn(record, "message")) {
      const message = record.message as {
        call: { id: string };
        artifact: {
          structuredOutputs: Record<string, { name: string; result: string }>;
        };
      };
      const field = Object.values(message.artifact.structuredOutputs).find(
        (item) => item.name === "slotparity_outcome",
      );
      requireInput(field, "Missing booking outcome.");
      yield [message.call.id, field.result];
    } else {
      const analysis = record.call_analysis as {
        custom_analysis_data: { slotparity_outcome: string };
      };
      yield [
        record.call_id as string,
        analysis.custom_analysis_data.slotparity_outcome,
      ];
    }
  }
}

function parsePeriod(path: string): Period {
  const manifest = safePath(realpathSync("."), path);
  requireInput(
    extname(manifest).toLowerCase() === ".json",
    "Use a JSON manifest.",
  );
  const base = dirname(manifest);
  const source = readBounded(manifest, 16384);
  const data = asRow(JSON.parse(source), [
    "mode",
    "month",
    "workflow",
    "cycles",
  ]);
  const { mode, month, workflow } = data;
  requireInput(
    mode === "synthetic" || mode === "operational",
    "Set mode to synthetic or operational.",
  );
  requireInput(
    typeof month === "string" && /^\d{4}-(0[1-9]|1[012])$/.test(month),
    "Use a report month in YYYY-MM format.",
  );
  requireInput(
    typeof workflow === "string" && Object.hasOwn(workflows, workflow),
    "Choose a workflow from monthly.md.",
  );
  requireInput(
    Array.isArray(data.cycles) &&
      data.cycles.length >= 1 &&
      data.cycles.length <= 4,
    "Supply one to four review cycles.",
  );
  const specs = data.cycles.map((raw) =>
    asRow(raw, [
      "reviewedOn",
      "start",
      "end",
      "retestOf",
      "calls",
      "calendar",
      "eligibleCalls",
      "eligibleEvents",
      "change",
    ]),
  );
  // The strict manifest has exactly two object levels. Reject duplicate field names.
  const colonCount =
    source.replace(/"(?:\\.|[^"\\])*"/g, "").split(":").length - 1;
  requireInput(
    colonCount ===
      Object.keys(data).length +
        specs.reduce((n, r) => n + Object.keys(r).length, 0),
    "Duplicate or nested manifest field.",
  );
  const owners = new Map<string, number>();
  const cycles: Cycle[] = [];
  let previousDate = "";
  let lastEnd = "";
  for (const [index, spec] of specs.entries()) {
    const number = index + 1;
    const reviewedOn = asDate(spec.reviewedOn);
    requireInput(
      reviewedOn.startsWith(month + "-") && reviewedOn >= previousDate,
      "Review dates must be ordered within the report month.",
    );
    previousDate = reviewedOn;
    const change = spec.change;
    requireInput(
      typeof change === "string" &&
        Object.hasOwn(annotations, change) &&
        (index === 0) === (change === "baseline"),
      "Set baseline only on the first review and choose a listed change on each later review.",
    );
    let original = number;
    let start: string;
    let end: string;
    let parent: Cycle | undefined;
    if (Object.hasOwn(spec, "retestOf")) {
      const ref = spec.retestOf;
      requireInput(
        typeof ref === "number" &&
          Number.isInteger(ref) &&
          ref > 0 &&
          ref < number,
        "Retest must refer to an earlier new period.",
      );
      parent = cycles[ref - 1];
      requireInput(
        parent &&
          parent.original === ref &&
          spec.start === undefined &&
          spec.end === undefined,
        "A retest inherits its original dates. Reference the new period directly.",
      );
      original = ref;
      start = parent.start;
      end = parent.end;
    } else {
      start = asDate(spec.start);
      end = asDate(spec.end);
      requireInput(
        start <= end && end <= reviewedOn && start > lastEnd,
        "New periods must be ordered, disjoint and end by their review date.",
      );
      lastEnd = end;
    }
    const calls = readExport(base, spec.calls);
    const events = readExport(base, spec.calendar);
    const digest = createHash("sha256").update(calls.text).digest("hex");
    requireInput(
      !parent || parent.callsHash === digest,
      "Retests must reuse the exact original call snapshot.",
    );
    const { summary, entries } = compareFiles(calls, events);
    const eligibleCalls = coverage(spec.eligibleCalls, summary.calls);
    const eligibleEvents = coverage(spec.eligibleEvents, summary.events);
    requireInput(
      !parent || eligibleCalls === parent.eligibleCalls,
      "Retests must keep the original eligible call count.",
    );
    function claim(key: string) {
      const owner = owners.get(key);
      requireInput(
        !owner || owner === original,
        "Overlapping records across periods. Align source scope or use retestOf.",
      );
      owners.set(key, original);
    }
    const flagged = new Set(
      entries.map((row) => row.callRecord).filter(Boolean),
    );
    const cleared = parent
      ? [...parent.flagged].filter((row) => !flagged.has(row)).length
      : 0;
    const added = parent
      ? [...flagged].filter((row) => !parent.flagged.has(row)).length
      : 0;
    let booked = 0;
    let bookedMatched = 0;
    let record = 0;
    for (const [id, outcome] of keys(calls, false)) {
      claim("call/" + id);
      record++;
      if (outcome === "booked") {
        booked++;
        if (!flagged.has(String(record))) bookedMatched++;
      }
    }
    for (const [id, event] of keys(events, true)) {
      claim("call/" + id);
      claim("event/" + event);
    }
    requireInput(
      record === summary.calls &&
        flagged.size === summary.calls - summary.counts.matched,
      "Reconciliation scope could not be verified.",
    );
    cycles.push({
      number,
      reviewedOn,
      start,
      end,
      original,
      change: annotations[change as keyof typeof annotations],
      eligibleCalls,
      eligibleEvents,
      summary,
      booked,
      bookedMatched,
      callsHash: digest,
      flagged,
      cleared,
      added,
    });
  }
  return {
    month,
    workflow: workflows[workflow as keyof typeof workflows],
    synthetic: mode === "synthetic",
    cycles,
  };
}

const checks: [Exclude<keyof Summary["counts"], "matched">, string, string][] =
  [
    [
      "missing",
      "Missing",
      "Check the write receipt, sync delay and export window.",
    ],
    [
      "duplicate",
      "Duplicate",
      "Compare retries and IDs before removing an event.",
    ],
    [
      "shifted",
      "Time differs",
      "Compare UTC offsets and subsequent reschedules.",
    ],
    [
      "cancelled",
      "Cancelled",
      "Check the cancellation history and any replacement.",
    ],
    [
      "unexpected",
      "Unexpected",
      "Check for a later write or an incorrect call label.",
    ],
    [
      "uncertain",
      "Uncertain",
      "Resolve holds, unknown outcomes and conflicts.",
    ],
    ["orphan", "Unlinked", "Verify call coverage and the shared booking key."],
  ];

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
function num(n: number): string {
  return n.toLocaleString("en-US");
}
function dateName(day: string, monthOnly = false): string {
  return escapeHtml(
    new Date(day).toLocaleDateString(
      "en-GB",
      monthOnly
        ? { year: "numeric", month: "long", timeZone: "UTC" }
        : { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" },
    ),
  );
}
function quantity(n: number, name: string): string {
  return num(n) + " " + name + (n === 1 ? "" : "s");
}
function coverageCell(included: number, total: number): string {
  return `<td class="${included < total ? "attention" : ""}">${num(included)}<span> / ${num(total)}</span></td>`;
}

const styles = `
*{box-sizing:border-box}
:root{--ink:#151e2f;--red:#c7370b;--muted:#526070;--line:#dce1e7;--fog:#f5f7fa;--pale:#fff1ea}
body{margin:0;color:var(--ink);background:var(--fog);font:16px/1.42 "Helvetica Neue",Helvetica,Arial,sans-serif;letter-spacing:-.012em;font-variant-numeric:tabular-nums}
main{max-width:1070px;margin:2.2rem auto;background:white;padding:3rem clamp(1.3rem,5vw,4.5rem);border-top:5px solid var(--ink)}
h1,h2,p,dt,dd,dl{margin:0}
header,footer,.row{display:flex;align-items:baseline;justify-content:space-between;gap:1rem}
header{padding-bottom:1.55rem;border-bottom:1px solid var(--line);align-items:center}
.logo{font-size:1.5rem;line-height:1;font-weight:700;letter-spacing:-.06em;display:inline-flex;align-items:center;gap:.45em}
.logo:before{content:"";width:.75em;height:.75em;background:linear-gradient(90deg,var(--red) 0% 40%,transparent 40% 60%,var(--red) 60%);transform:skewX(-18deg);display:inline-block}
.tag,.eyebrow,footer{font:600 .79rem/1.4 "SFMono-Regular",Consolas,monospace;text-transform:uppercase;letter-spacing:.065em}
.tag,.eyebrow,.attention{color:var(--red)}
.tag,.row p{text-align:right}
.eyebrow{margin-top:2rem}
h1{font-size:clamp(2rem,4vw,3rem);line-height:1.06;letter-spacing:-.055em;font-weight:600;margin:.6rem 0}
h2{font-size:1.32rem;letter-spacing:-.036em;font-weight:600;white-space:nowrap;flex-shrink:0}
p,.help{color:var(--muted)}
dl{display:grid;grid-template-columns:repeat(4,1fr);margin:1.55rem 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:1.1rem 0;gap:1rem}
dl>div{display:block}
dt{font-size:.91rem;color:var(--muted);margin-bottom:.28rem}
dd{font-size:1.86rem;letter-spacing:-.045em;font-weight:600;line-height:1.2}
section{margin-top:1.8rem}
.row{margin-bottom:.55rem}
.row p{flex:1}
.row p,.note,.warning,aside{font-size:.91rem}
.table{overflow-x:auto}
table{width:100%;border-spacing:0;border-collapse:collapse;font-size:.92rem;text-align:right}
th,td{border-bottom:1px solid var(--line);padding:.55rem .5rem;line-height:1.32}
thead th{background:var(--fog);font-size:.85rem;color:var(--ink);font-weight:600}
th:first-child,.checks :is(td,th):last-child{text-align:left}
tbody th{text-align:left;font-weight:600}
small,td span{color:var(--muted);font-size:.92em;font-weight:400}
small{display:block;white-space:nowrap;line-height:1.4}
td{white-space:nowrap}
.checks td:last-child{white-space:normal;color:var(--muted);padding-left:1.3rem}
.checks th:last-child{padding-left:1.3rem}
.checks td:not(:last-child){min-width:3.3rem}
.attention{font-weight:600}
.note,.warning{margin-top:.7rem}
.warning,aside{background:var(--pale);color:var(--ink);padding:.75rem 1rem;border-left:3px solid var(--red)}
aside{background:var(--fog);border-color:var(--ink);margin-top:1.1rem}
aside p{color:var(--ink)}
aside p+p{margin-top:.35rem}
footer{padding-top:1rem;margin-top:1.6rem;border-top:1px solid var(--ink);color:var(--muted);font-size:.74rem;align-items:center}
@media screen and (max-width:750px){
  main{margin:0;padding:1.35rem}
  dl{grid-template-columns:1fr 1fr}
  .row{display:block}
  .row p{text-align:left}
  .checks{min-width:560px}
  .table{padding-bottom:.3rem}
  .logo{font-size:1.28rem}
  .tag,.eyebrow{font-size:.71rem}
}
@page{size:A4 portrait;margin:13mm}
@media print{
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  html{font-size:11.5px}
  html.short{font-size:13px}
  body{background:white;line-height:1.3}
  main{padding:0;margin:0;max-width:none;border:0}
  header{padding-bottom:1rem}
  h1{font-size:2.45rem}
  .eyebrow{margin-top:1.1rem}
  dl{padding:.75rem 0;margin:1.1rem 0}
  dd{font-size:1.63rem}
  section{margin-top:1.1rem}
  aside{margin-top:.7rem}
  th,td{padding:.39rem .42rem}
  .table{overflow:visible}
  footer{margin-top:1rem;padding-top:.7rem}
  tr,dl,aside,.warning,footer{break-inside:avoid}
  h1,h2,.row{break-after:avoid}
}
`;

function render(period: Period): string {
  const { cycles } = period;
  const initial = cycles.filter((c) => c.number === c.original);
  const retests = cycles.filter((c) => c.number !== c.original);
  const total = (pick: (cycle: Cycle) => number) =>
    initial.reduce((sum, c) => sum + pick(c), 0);
  const calls = total((c) => c.summary.calls);
  const matched = total((c) => c.summary.counts.matched);
  const flagged = calls - matched;
  const booked = total((c) => c.booked);
  const confirmed = total((c) => c.bookedMatched);
  const orphans = total((c) => c.summary.counts.orphan);
  const month = dateName(period.month + "-01", true);
  const mode = period.synthetic ? "Synthetic example" : "Operational review";
  const partial = cycles.filter(
    (c) =>
      c.eligibleCalls > c.summary.calls || c.eligibleEvents > c.summary.events,
  );
  const substantiveChanges = cycles.some(
    (c) =>
      c.change !== annotations.baseline &&
      c.change !== annotations.unchanged &&
      c.change !== annotations.calendar_refreshed,
  );
  const headline =
    flagged === 0
      ? calls === 1
        ? "One call matched"
        : "All " + quantity(calls, "call") + " matched"
      : num(flagged) + " of " + quantity(calls, "call") + " flagged";
  const caption = `${quantity(initial.length, "new period")} and ${quantity(retests.length, "retest")}. Totals include each new period once.`;
  const snapshotRows = cycles
    .map((c) => {
      const retest = c.original !== c.number;
      return `<tr><th scope="row">${c.number} · ${dateName(c.reviewedOn)}<small>${retest ? "Retest of " + c.original : "New period"} · ${escapeHtml(c.change)}</small>
    ${retest ? "" : `<small>${dateName(c.start)} to ${dateName(c.end)}</small>`}</th>
      ${coverageCell(c.summary.calls, c.eligibleCalls)}
      ${coverageCell(c.summary.events, c.eligibleEvents)}
      <td>${num(c.summary.counts.matched)}</td>
      <td>${c.booked ? num(c.bookedMatched) + " / " + num(c.booked) : "N/A"}</td>
      <td class="${c.flagged.size ? "attention" : ""}">${num(c.flagged.size)}</td>
      <td>${num(c.summary.counts.orphan)}</td></tr>`;
    })
    .join("");
  const findings = checks
    .map(
      ([key, label, guide]) =>
        `<tr><th scope="row">${label}</th>${cycles.map((c) => `<td class="${c.summary.counts[key] ? "attention" : ""}">${num(c.summary.counts[key])}</td>`).join("")}<td>${guide}</td></tr>`,
    )
    .join("");
  const changes = retests
    .map(
      (c) =>
        `<p><strong>Review ${c.number} against ${c.original}.</strong> Previously flagged calls now matching <strong>${num(c.cleared)}</strong>. Still flagged <strong>${num(c.flagged.size - c.added)}</strong>. Newly flagged <strong>${num(c.added)}</strong>.</p>`,
    )
    .join("");
  return `<!doctype html>
<html lang="en" class="${cycles.length <= 2 ? "short" : "full"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';base-uri 'none';form-action 'none'">
<title>SlotParity · ${mode} · ${month}</title><style>${styles}</style></head>
<body><main>
<header><div class="logo">SlotParity</div><div class="tag">${mode}<br>${month}</div></header>
<p class="eyebrow">Monthly review / ${escapeHtml(period.workflow)} / First snapshots</p>
<h1>${headline}</h1>
<p>${caption}</p>
<dl>
<div><dt>Calls reviewed</dt><dd>${num(calls)}</dd></div>
<div><dt>Time matched / booked</dt><dd>${booked ? num(confirmed) + " / " + num(booked) : "N/A"}</dd></div>
<div><dt>Matched non-bookings</dt><dd>${num(matched - confirmed)}</dd></div>
<div><dt>Unlinked groups</dt><dd>${num(orphans)}</dd></div>
</dl>
<section><div class="row"><h2>Review cycles</h2><p>Calls and events show included / eligible records.</p></div>
<div class="table"><table aria-label="Review cycles and coverage"><thead><tr><th scope="col">Review and scope</th><th scope="col">Calls</th><th scope="col">Events</th><th scope="col">All<br>matches</th><th scope="col">Matched<br>/ booked</th><th scope="col">Flagged<br>calls</th><th scope="col">Unlinked<br>groups</th></tr></thead>
<tbody>${snapshotRows}</tbody></table></div>
${partial.length ? `<p class="warning"><strong>Partial coverage in ${partial.length === 1 ? "review" : "reviews"} ${partial.map((c) => c.number).join(", ")}.</strong> Check the missing source records before drawing conclusions. Flags can reflect incomplete exports.</p>` : ""}
<p class="note">A booked match requires one confirmed event at the promised instant without an unresolved hold. All matches include correct non-bookings. N/A means no calls were labelled booked. ${substantiveChanges ? "Scope changed. Compare the affected periods separately." : ""}</p>
${changes ? `<aside aria-label="Retest movement">${changes}</aside>` : ""}</section>
<section><div class="row"><h2>What to check</h2><p>Each numbered column refers to a review above.</p></div>
<div class="table"><table class="checks" aria-label="Exception counts by review"><thead><tr><th scope="col">Finding</th>${cycles.map((c) => `<th scope="col">${c.number}</th>`).join("")}<th scope="col">Next check</th></tr></thead><tbody>${findings}</tbody></table></div>
<p class="note">Each call receives one finding. Unlinked groups are distinct calendar keys without a call in the same export. Source totals and scope changes are operator declarations. These snapshots cannot establish cause, completion of work or lost revenue.</p>
</section>
<footer><span>SlotParity / ${month}</span><span>${period.synthetic ? "Synthetic data only" : "Aggregate report"} · ${quantity(cycles.length, "review")}</span></footer>
</main></body></html>
`;
}

export function monthlyReport(manifest: string): string {
  try {
    return render(parsePeriod(manifest));
  } catch (error) {
    if (error instanceof InputError) throw error;
    // Never echo paths, data fragments, JSON parse details or account names.
    throw new InputError(
      "Check file access, UTF-8, the JSON manifest and each snapshot pair with the local CLI.",
    );
  }
}

function main(args: string[]): void {
  const usage =
    "Usage: node src/monthly.ts integrations/monthly-demo.json > monthly-demo.html\n";
  if (args.length === 1 && args[0] === "--help") {
    process.stdout.write(usage);
    return;
  }
  if (args.length !== 1 || !args[0]) {
    process.stderr.write(usage);
    process.exitCode = 2;
    return;
  }
  try {
    process.stdout.write(monthlyReport(args[0]));
  } catch (error) {
    process.stderr.write(
      "SlotParity: " +
        (error instanceof InputError
          ? error.message
          : "Invalid report inputs.") +
        "\n",
    );
    process.exitCode = 2;
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main(process.argv.slice(2));
