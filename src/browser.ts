import { audit, type Status } from "./audit.ts";
import {
  compareFiles,
  type LocalExport,
  type Comparison,
  MAX_INPUT_BYTES,
} from "./adapters.ts";
import { cases, replayBatch } from "./pack.ts";

const id = <T extends HTMLElement = HTMLElement>(key: string) => {
  const node = document.getElementById(key);
  if (!node) throw Error("Missing UI element " + key);
  return node as T;
};
const txt = (key: string, value: string) => {
  id(key).textContent = value;
};
const on = (key: string, act: () => void) =>
  id(key).addEventListener("click", act);
function el(tag: string, content: string) {
  const n = document.createElement(tag);
  n.textContent = content;
  return n;
}
function download(
  name: string,
  data: BlobPart,
  type = "text/csv;charset=utf-8",
) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const names: Record<Status, string> = {
  matched: "Matched",
  missing: "Missing",
  duplicate: "Duplicate",
  shifted: "Wrong time",
  cancelled: "Cancelled",
  unexpected: "Unexpected",
  uncertain: "Uncertain",
  orphan: "No call",
};
const demoButtons =
  document.querySelectorAll<HTMLButtonElement>("[data-scene]");
const waveform = document.getElementById("audio")!;
for (let i = 0; i < 103; i++) {
  const shape = [
    0.26, 0.82, 0.38, 1, 0.31, 0.78, 0.19, 0.91, 0.4, 0.1, 0.67, 0.98, 0.66,
    0.24, 0.75, 0.33, 0.14,
  ];
  const amp = shape[Math.floor(i / 6.1)] ?? 0.2;
  const h = Math.round(
    3 + amp * (13 + 31 * Math.abs(Math.sin(i * 4.83) * Math.cos(i * 0.79))),
  );
  const bar = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  Object.entries({
    x: i * 4,
    y: (48 - h) / 2,
    width: 2.55,
    height: h,
    rx: 1.3,
  }).forEach(([k, v]) => bar.setAttribute(k, String(v)));
  waveform.append(bar);
}
function scene(caseId: string) {
  const ex = cases.find((x) => x.id === caseId)!;
  const item = audit(ex.calls, ex.calendar).rows[0]!;
  const s = item.status;
  demoButtons.forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.scene === caseId)),
  );
  txt("demoId", caseId);
  txt(
    "promise",
    s === "shifted"
      ? "“You’re booked for Wednesday at 9 am.”"
      : "“You’re booked for Tuesday at 9 am.”",
  );
  txt("eventBadge", s === "shifted" ? "Wrong day" : names[s]);
  id("eventBadge").classList.toggle("good", s === "matched");
  const labels =
    s === "missing"
      ? ["No linked event"]
      : s === "duplicate"
        ? ["Tue · Visit A", "Tue · Visit B"]
        : ["Tuesday · Confirmed"];
  id("blocks").replaceChildren(
    ...labels.map((t) => {
      const n = el("span", t);
      n.className = s;
      return n;
    }),
  );
}
demoButtons.forEach((b) =>
  b.addEventListener("click", () => scene(b.dataset.scene!)),
);
scene("SP-01");

const sampleCalls =
  [
    "call_id,outcome,promised_at",
    "a001,booked,2027-01-05T09:00:00-05:00",
    "a002,booked,2027-01-05T15:00:00Z",
    "a003,booked,2027-01-05T16:00:00Z",
    "a004,booked,2027-01-05T17:00:00Z",
    "a005,not_booked,",
  ].join("\r\n") + "\r\n";
const sampleCalendar =
  [
    "call_id,event_id,status,starts_at",
    "a001,e0001,confirmed,2027-01-05T14:00:00Z",
    "a003,e0002,confirmed,2027-01-05T16:00:00Z",
    "a003,e0003,confirmed,2027-01-05T16:00:00Z",
    "a004,e0004,confirmed,2027-01-05T18:00:00Z",
  ].join("\r\n") + "\r\n";
const corrected =
  [
    "call_id,event_id,status,starts_at",
    "a001,e0001,confirmed,2027-01-05T14:00:00Z",
    "a002,e0005,confirmed,2027-01-05T15:00:00Z",
    "a003,e0002,confirmed,2027-01-05T16:00:00Z",
    "a004,e0004,confirmed,2027-01-05T17:00:00Z",
  ].join("\r\n") + "\r\n";
const fileNames = { calls: "callName", events: "eventName" };
type InputKey = keyof typeof fileNames;
const inputs = Object.keys(fileNames) as InputKey[];
let files: Partial<Record<InputKey, File>> = {};
const run = id<HTMLButtonElement>("run");
const filter = id<HTMLSelectElement>("filter");
const save = id<HTMLButtonElement>("save");
let results: Comparison | undefined;
let version = 0;
let page = 0;
const pageSize = 8;
function dismiss() {
  version++;
  results = undefined;
  run.disabled = false;
  run.textContent = "Run check";
  id("report").hidden = true;
  id("error").hidden = true;
  txt("error", "");
  for (const part of [
    "reviews",
    "summary",
    "breakdown",
    "explain",
    "runType",
    "nRows",
    "pg",
    "filter",
  ])
    id(part).replaceChildren();
}
function clear() {
  dismiss();
  files = {};
  for (const input of inputs) {
    id<HTMLInputElement>(input).value = "";
    id(input).closest("label")!.classList.remove("chosen", "drag");
    txt(fileNames[input], "Choose a file or drop it here");
  }
}
function fail(message: string) {
  txt("error", message);
  id("error").hidden = false;
  id("error").scrollIntoView({ block: "nearest" });
}
function choose(field: InputKey, list: FileList | null) {
  if (!list || list.length === 0) return;
  dismiss();
  // Some browsers mutate the live FileList when the picker is reset.
  const count = list.length;
  const f = list[0]!;
  delete files[field];
  const input = id<HTMLInputElement>(field);
  const label = input.closest("label")!;
  input.value = "";
  label.classList.remove("chosen");
  txt(fileNames[field], "Choose a file or drop it here");
  if (count !== 1) return fail("Choose just one file for each export.");
  if (!/\.(csv|json)$/i.test(f.name))
    return fail("Choose an uncompressed .csv or .json file.");
  if (!f.size)
    return fail(
      "The selected file is empty. Choose an export with its header.",
    );
  if (f.size > (/\.csv$/i.test(f.name) ? 5 * 1024 * 1024 : MAX_INPUT_BYTES))
    return fail("File too large. CSV allows 5 MiB and JSON 20 MiB per file.");
  files[field] = f;
  label.classList.add("chosen");
  txt(fileNames[field], f.name);
}
for (const input of inputs) {
  const field = id<HTMLInputElement>(input),
    parent = field.closest("label")!;
  field.addEventListener("change", () => choose(input, field.files));
  parent.addEventListener("dragover", (e) => {
    e.preventDefault();
    parent.classList.add("drag");
  });
  parent.addEventListener("dragleave", () => parent.classList.remove("drag"));
  parent.addEventListener("drop", (e) => {
    e.preventDefault();
    parent.classList.remove("drag");
    choose(input, e.dataTransfer?.files ?? null);
  });
}
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());
async function readFile(file: File): Promise<LocalExport> {
  try {
    return {
      format: /\.json$/i.test(file.name) ? "json" : "csv",
      text: new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      ),
    };
  } catch {
    throw Error("Could not read the file. Check access and UTF-8 encoding.");
  }
}

function displayRows() {
  if (!results) return;
  const chosen = filter.value;
  const selected = results.entries.filter(
    (x) => !chosen || chosen === x.status,
  );
  const n = selected.length;
  const current = selected.slice(page * pageSize, (page + 1) * pageSize);
  const list = id("reviews");
  list.replaceChildren();
  for (const row of current) {
    const n = el("div", "");
    n.className = "review";
    const reason = el("p", row.reason);
    reason.append(el("small", row.next));
    const ids = row.eventRecords.split("|");
    const numbers =
      ids.slice(0, 8).join(", ") +
      (ids.length > 8 ? " +" + (ids.length - 8) + " more" : "");
    n.append(
      el("span", row.callRecord || "None"),
      el("span", numbers || "None"),
      el("strong", names[row.status]),
      reason,
    );
    list.append(n);
  }
  if (!n) {
    const empty = el(
      "p",
      "No discrepancies in these records. Verify export coverage and the original labels before drawing conclusions.",
    );
    empty.className = "empty";
    list.append(empty);
  }
  txt("nRows", n + (n === 1 ? " item" : " items"));
  const pages = Math.ceil(n / pageSize);
  id("pager").hidden = pages <= 1;
  id<HTMLButtonElement>("prev").disabled = page === 0;
  id<HTMLButtonElement>("next").disabled = page + 1 >= pages;
  txt("pg", page + 1 + " of " + pages);
}
function show(
  data: Comparison,
  label: string,
  exampleMode: "before" | "after" | "other" = "other",
) {
  results = data;
  page = 0;
  id("error").hidden = true;
  const { summary: s } = data;
  const count = s.counts;
  txt("runType", label);
  const summary = id("summary");
  summary.replaceChildren();
  for (const [name, n] of [
    ["Call records", s.calls],
    ["Calendar events", s.events],
    ["Matches", count.matched],
    ["For review", s.review],
  ] as const) {
    const item = el("div", "");
    item.append(el("span", name), el("strong", n.toLocaleString("en-GB")));
    if (name === "For review" && n) item.className = "flag";
    summary.append(item);
  }
  const detail = el(
    "span",
    (s.calls + count.orphan === 1
      ? s.review
        ? "One result needs review. "
        : "One match. "
      : s.review +
        " of " +
        (s.calls + count.orphan) +
        " ID groups need review. ") +
      count.orphan +
      (count.orphan === 1
        ? " ID appears only in the calendar."
        : " IDs appear only in the calendar."),
  );
  id("explain").replaceChildren(detail);
  if (exampleMode !== "other") {
    const swap = document.createElement("button");
    swap.className = "text";
    swap.id = "swap";
    swap.textContent =
      exampleMode === "before"
        ? "Recheck with corrected sample"
        : "Restore original sample";
    swap.addEventListener("click", () => sample(exampleMode === "before"));
    id("explain").append(document.createElement("br"), swap);
  }
  filter.replaceChildren(new Option("All exceptions", ""));
  id("breakdown").replaceChildren();
  for (const key of Object.keys(names) as Status[]) {
    id("breakdown").append(el("span", names[key] + " · " + count[key]));
    if (key !== "matched" && count[key])
      filter.add(new Option(names[key] + " (" + count[key] + ")", key));
  }
  filter.disabled = s.review === 0;
  save.disabled = s.review === 0;
  displayRows();
  id("report").hidden = false;
  id("report").focus({ preventScroll: true });
  id("report").scrollIntoView({ block: "start" });
}
function generate(
  calls: string,
  events: string,
  label: string,
  exampleMode: "before" | "after" | "other" = "other",
) {
  dismiss();
  const data = compareFiles(
    { format: "csv", text: calls },
    { format: "csv", text: events },
  );
  show(data, label, exampleMode);
}
function sample(fixed = false) {
  generate(
    sampleCalls,
    fixed ? corrected : sampleCalendar,
    fixed ? "SYNTHETIC RECHECK" : "SYNTHETIC SAMPLE",
    fixed ? "after" : "before",
  );
}
on("sample", () => sample());
on("clear", clear);
on("run", async () => {
  dismiss();
  const { calls, events } = files;
  if (!calls || !events)
    return fail(
      "Choose both the call outcomes and the calendar export to run a check.",
    );
  const token = version;
  run.disabled = true;
  run.textContent = "Checking…";
  try {
    const [a, b] = await Promise.all([readFile(calls), readFile(events)]);
    if (token !== version) return;
    show(compareFiles(a, b), "LOCAL EXPORTS");
  } catch (e) {
    if (token === version)
      fail(e instanceof Error ? e.message : "Check the format of the exports.");
  } finally {
    if (token === version) {
      run.disabled = false;
      run.textContent = "Run check";
    }
  }
});
on("prev", () => {
  if (page > 0) page--;
  displayRows();
});
on("next", () => {
  page++;
  displayRows();
});
filter.addEventListener("change", () => {
  page = 0;
  displayRows();
});
on("save", () => {
  if (results?.entries.length)
    download("slotparity-all-exceptions.csv", results.reviewCsv);
});
on("print", () => window.print());
document.querySelectorAll<HTMLButtonElement>("[data-example]").forEach((b) =>
  b.addEventListener("click", () => {
    const first = b.dataset.example === "calls";
    download(
      first ? "calls.csv" : "calendar.csv",
      first ? sampleCalls : sampleCalendar,
    );
  }),
);
const exercise = id<HTMLSelectElement>("exercise");
for (const item of cases)
  exercise.add(new Option(item.id + " · " + item.title, item.id));
function chosenCase() {
  return cases.find((x) => x.id === exercise.value)!;
}
function updateCase() {
  const c = chosenCase();
  txt("caseType", c.category);
  txt("caseTitle", c.title);
  txt("caseText", c.scenario);
  txt("caseExpected", c.expected);
  txt("expect", names[c.status]);
  id("expect").classList.toggle("good", c.status === "matched");
  txt("snippetOne", c.calls.trim());
  txt("snippetTwo", c.calendar.trim());
}
exercise.addEventListener("change", updateCase);
exercise.value = "SP-06";
updateCase();
on("replay", () => {
  const c = chosenCase();
  generate(c.calls, c.calendar, "SYNTHETIC · " + c.id);
});
on("runall", () => {
  const batch = replayBatch();
  generate(batch.calls, batch.calendar, "40 SYNTHETIC TARGETS");
});
on("kitDownload", () => {
  const bytes = Uint8Array.from(atob("__KIT__"), (s) => s.charCodeAt(0));
  download("slotparity-40.zip", bytes, "application/zip");
});

const dialog = id<HTMLDialogElement>("details");
function openView(name: string) {
  for (const item of ["formatView", "privacyView", "inquiryView"])
    id(item).hidden = item !== name;
  dialog.showModal();
  dialog.scrollTop = 0;
}
on("formats", () => openView("formatView"));
on("privacy", () => openView("privacyView"));
dialog
  .querySelector("button.close")!
  .addEventListener("click", () => dialog.close());
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) {
    const b = dialog.getBoundingClientRect();
    if (
      e.clientX < b.left ||
      e.clientX > b.right ||
      e.clientY < b.top ||
      e.clientY > b.bottom
    )
      dialog.close();
  }
});
let service = "audit";
let request = "";
function compose() {
  const value = (key: string) => id<HTMLSelectElement>(key).value;
  const recurring = service === "monthly";
  const single = service === "single";
  const price = single
    ? "€190 one-off"
    : recurring
      ? "€2,000 monthly"
      : "€2,500 one-off";
  const type = single
    ? "single-case review"
    : recurring
      ? "monthly review"
      : "booking audit";
  txt(
    "requestTitle",
    single
      ? "Single-case review"
      : recurring
        ? "Monthly review"
        : "Booking audit",
  );
  txt(
    "requestPrice",
    price +
      " before any applicable tax. Request a written scope and quote for " +
      (single ? "one test case." : "one booking workflow."),
  );
  const recipient = "adamzeraiki+slotparity@gmail.com";
  const subject = "SlotParity " + type + " enquiry";
  const body = [
    "Hi Adam,",
    "",
    "Please send the scope and a quote for a " + type + ".",
    "",
    "Scheduling system: " + value("platform"),
    "Monthly calls: " + value("volume"),
    "Shared call ID: " + value("join"),
    "",
    "Please confirm the expected inputs, turnaround and fees. This is a request for information only.",
  ].join("\n");
  request = "To: " + recipient + "\nSubject: " + subject + "\n\n" + body;
  id<HTMLAnchorElement>("compose").href =
    "mailto:" +
    recipient +
    "?subject=" +
    encodeURIComponent(subject) +
    "&body=" +
    encodeURIComponent(body);
  id("copyText").hidden = true;
  txt("copyStatus", "");
}
document.querySelectorAll<HTMLButtonElement>("[data-inquiry]").forEach((b) =>
  b.addEventListener("click", () => {
    service = b.dataset.inquiry ?? "audit";
    compose();
    openView("inquiryView");
  }),
);
for (const key of ["platform", "volume", "join"])
  id(key).addEventListener("change", compose);
on("copy", async () => {
  try {
    await navigator.clipboard.writeText(request);
    txt("copyStatus", "Request copied. Paste it into your email app.");
  } catch {
    const box = id("copyText");
    box.hidden = false;
    const text = box.querySelector("textarea")!;
    text.value = request;
    text.select();
    txt("copyStatus", "Copy this request into your email app.");
  }
});
window.addEventListener("pagehide", clear);
