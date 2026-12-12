import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  copyFileSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { monthlyReport } from "../src/monthly.ts";

const script = fileURLToPath(new URL("../src/monthly.ts", import.meta.url));
const dir = fileURLToPath(new URL("../integrations/", import.meta.url));
const date = "2027-01-03T13:00:00Z";
const callHeader = "call_id,outcome,promised_at\n";
const eventHeader = "call_id,event_id,status,starts_at\n";
const period = {
  reviewedOn: "2027-01-06",
  start: "2027-01-01",
  end: "2027-01-04",
  calls: "calls.csv",
  calendar: "cal.csv",
  eligibleCalls: 2,
  eligibleEvents: 2,
  change: "baseline",
};
const second = {
  ...period,
  reviewedOn: "2027-01-12",
  start: "2027-01-05",
  end: "2027-01-10",
  change: "unchanged",
  calls: "second.csv",
  calendar: "empty.csv",
  eligibleCalls: 1,
  eligibleEvents: 0,
};
const replay = {
  reviewedOn: "2027-01-07",
  calls: "calls.csv",
  calendar: "after.csv",
  eligibleCalls: 2,
  eligibleEvents: 1,
  change: "calendar_refreshed",
  retestOf: 1,
};
const base = {
  mode: "operational",
  month: "2027-01",
  workflow: "new_appointment",
  cycles: [period],
};
const demo = "integrations/monthly-demo.json";
let root: string;
function save(name: string, content: string) {
  writeFileSync(join(root, "review", name), content);
}
function run(...args: string[]) {
  return spawnSync("node", [script, ...args], {
    cwd: root,
    encoding: "utf8",
    timeout: 10000,
  });
}
function generate(data: unknown) {
  save("report.json", typeof data === "string" ? data : JSON.stringify(data));
  return run("review/report.json");
}
function checkInvalid(data: unknown) {
  const result = generate(data);
  expect(result.status).toBe(2);
  expect(result.stdout).toEqual("");
  expect(result.stderr).toMatch(/^SlotParity:/);
  expect(result.stderr).not.toMatch(/PRIVATE|<script|\/Users\/|\.csv|\.json/);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "slotparity-month-"));
  mkdirSync(join(root, "review"));
  save(
    "calls.csv",
    callHeader + `"PRIVATE_ONE",booked,${date}\r\nPRIVATE_TWO,not_booked,\r\n`,
  );
  save(
    "cal.csv",
    eventHeader +
      `"PRIVATE_ORPHAN",ONE,confirmed,${date}\nPRIVATE_ORPHAN,TWO,confirmed,${date}`,
  );
  save("after.csv", eventHeader + `PRIVATE_ONE,THREE,confirmed,${date}`);
  save("second.csv", callHeader + "other,not_booked,\n");
  save("empty.csv", eventHeader);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("aggregate monthly report", () => {
  it("renders a deterministic synthetic report with booked matches and the recheck separated", () => {
    const html = monthlyReport(demo);
    expect(html).toBe(monthlyReport(demo));
    expect(html).toContain("Synthetic example");
    expect(html).toContain("<h1>3 of 5 calls flagged</h1>");
    expect(html).toContain("Time matched / booked</dt><dd>1 / 4</dd>");
    expect(html).toContain("Matched non-bookings</dt><dd>1</dd>");
    expect(html).toContain(
      "Previously flagged calls now matching <strong>3</strong>",
    );
    expect(html).toContain("<td>4 / 4</td>");
    expect(html).not.toMatch(
      /<script|href=| src=|https?:|vapi|\.json|a00[1-5]|e000|T14:00/,
    );
    expect(html).toContain("size:A4 portrait");
    expect(html).toContain("default-src 'none'");
  });
  it("treats multiple calendar events with one absent call as one unlinked group", () => {
    const result = generate(base);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toContain("1 of 2 calls flagged");
    expect(result.stdout).toContain("Unlinked groups</dt><dd>1</dd>");
    expect(result.stdout).toContain("0 / 1</dd>");
    expect(result.stdout).not.toMatch(/PRIVATE|\.csv|T13:00/);
  });
  it("adds only disjoint periods, even with multiple retests and changing event totals", () => {
    const result = generate({
      ...base,
      cycles: [period, replay, { ...replay, reviewedOn: "2027-01-09" }, second],
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("1 of 3 calls flagged");
    expect(result.stdout).toContain("2 new periods and 2 retests");
    expect(
      result.stdout.match(/Previously flagged calls now matching <strong>1/g),
    ).toHaveLength(2);
  });
  it("shows new and remaining flags against the original snapshot", () => {
    save("after.csv", eventHeader + `PRIVATE_TWO,THREE,confirmed,${date}`);
    const result = generate({ ...base, cycles: [period, replay] });
    expect(result.stdout).toContain(
      "Still flagged <strong>1</strong>. Newly flagged <strong>1</strong>",
    );
  });
  it("flags partial coverage, changed annotations and zero booked records without a ratio", () => {
    const result = generate({
      ...base,
      cycles: [
        { ...second, change: "baseline", eligibleCalls: 5 },
        {
          ...replay,
          reviewedOn: "2027-01-14",
          calls: "second.csv",
          calendar: "empty.csv",
          eligibleCalls: 5,
          eligibleEvents: 0,
          change: "routing_changed",
        },
      ],
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Partial coverage in reviews 1, 2");
    expect(result.stdout).toContain("Booking route changed");
    expect(result.stdout).toContain("Time matched / booked</dt><dd>N/A");
    expect(result.stdout).toContain("Scope changed.");
  });
  it("supports Retell, Google page wrappers and calendar refreshes", () => {
    copyFileSync(join(dir, "retell.json"), join(root, "review", "input.json"));
    const e = {
      extendedProperties: { private: { call_id: "a001" } },
      id: "e0001",
      status: "confirmed",
      start: { dateTime: "2027-01-05T14:00:00Z" },
    };
    save(
      "events.json",
      JSON.stringify([
        {
          pageToken: null,
          response: { kind: "calendar#events", items: [], nextPageToken: "x" },
        },
        { pageToken: "x", response: { kind: "calendar#events", items: [e] } },
      ]),
    );
    const result = generate({
      ...base,
      cycles: [
        {
          ...period,
          calls: "input.json",
          calendar: "events.json",
          eligibleCalls: 5,
          eligibleEvents: 1,
        },
      ],
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("3 of 5 calls flagged");
    expect(result.stdout).toContain("Time matched / booked</dt><dd>1 / 4");
  });
});

describe("manifest constraints", () => {
  it("rejects duplicate, invalid and unrecognized fields without displaying private inputs", () => {
    checkInvalid('{"PRIVATE":"broken');
    checkInvalid(
      JSON.stringify(base).replace('"month":', '"month":"2027-02","month":'),
    );
    checkInvalid({ ...base, month: "2027-19" });
    checkInvalid({ ...base, mode: "PRIVATE" });
    checkInvalid({ ...base, workflow: "<script>PRIVATE</script>" });
    checkInvalid({ ...base, notes: "PRIVATE" });
    checkInvalid({ ...base, cycles: [{ ...period, change: "PRIVATE" }] });
  });
  it("requires one to four chronological cycles", () => {
    checkInvalid({ ...base, cycles: [] });
    checkInvalid({ ...base, cycles: [period, replay, replay, replay, replay] });
    checkInvalid({
      ...base,
      cycles: [period, { ...replay, reviewedOn: "2027-01-05" }],
    });
    checkInvalid({
      ...base,
      cycles: [period, { ...replay, reviewedOn: "2027-02-01" }],
    });
    checkInvalid({ ...base, cycles: [{ ...period, end: "2027-02-30" }] });
    checkInvalid({ ...base, cycles: [{ ...period, end: "2027-01-08" }] });
  });
  it("rejects overlapping date ranges, repeated IDs and reopened orphan groups", () => {
    checkInvalid({
      ...base,
      cycles: [period, { ...second, start: "2027-01-04" }],
    });
    checkInvalid({
      ...base,
      cycles: [period, { ...second, calls: "calls.csv", eligibleCalls: 2 }],
    });
    save("second.csv", callHeader + "PRIVATE_ORPHAN,not_booked,");
    checkInvalid({ ...base, cycles: [period, second] });
    save("second.csv", callHeader + "other,not_booked,");
    save("empty.csv", eventHeader + `other,ONE,confirmed,${date}`);
    checkInvalid({
      ...base,
      cycles: [period, { ...second, eligibleEvents: 1 }],
    });
  });
  it("prevents cross-format double counting", () => {
    copyFileSync(join(dir, "vapi.json"), join(root, "review", "input.json"));
    save("second.csv", callHeader + "a001,not_booked,");
    checkInvalid({
      ...base,
      cycles: [{ ...period, calls: "input.json", eligibleCalls: 5 }, second],
    });
  });
  it("rejects changed call labels, scope count drift and retest-of-retest references", () => {
    save(
      "changed.csv",
      callHeader + "PRIVATE_ONE,unknown,\nPRIVATE_TWO,not_booked,",
    );
    for (const patch of [
      { calls: "changed.csv" },
      { eligibleCalls: 3 },
      { retestOf: 2 },
      { start: period.start },
    ]) {
      checkInvalid({ ...base, cycles: [period, { ...replay, ...patch }] });
    }
    checkInvalid({
      ...base,
      cycles: [period, replay, { ...replay, retestOf: 2 }],
    });
  });
  it("rejects missing, fractional or insufficient source counts", () => {
    for (const patch of [
      { eligibleCalls: undefined },
      { eligibleCalls: 1 },
      { eligibleEvents: 1.5 },
      { eligibleEvents: 1 },
    ])
      checkInvalid({ ...base, cycles: [{ ...period, ...patch }] });
  });
  it("rejects traversal, Windows-style and absolute paths even when targets exist", () => {
    const absolute = join(root, "PRIVATE.csv");
    writeFileSync(absolute, callHeader + "other,unknown,");
    for (const calls of [
      absolute,
      "../PRIVATE.csv",
      "folder/../../PRIVATE.csv",
      "C:\\PRIVATE.csv",
      "\\\\server\\PRIVATE.csv",
      "/tmp/PRIVATE.csv",
    ]) {
      checkInvalid({ ...base, cycles: [{ ...period, calls }] });
    }
    expect(run(join(root, "review", "report.json")).status).toBe(2);
  });
  it.skipIf(process.platform === "win32")(
    "refuses symlink and hard-link escapes",
    () => {
      const unrelated = join(root, "PRIVATE.csv");
      writeFileSync(unrelated, callHeader + "other,unknown,");
      symlinkSync(unrelated, join(root, "review", "soft.csv"));
      linkSync(unrelated, join(root, "review", "hard.csv"));
      for (const calls of ["soft.csv", "hard.csv"])
        checkInvalid({ ...base, cycles: [{ ...period, calls }] });
    },
  );
  it("fails closed on oversized manifests, oversized snapshots and malformed underlying data", () => {
    checkInvalid(" ".repeat(16384) + JSON.stringify(base));
    truncateSync(join(root, "review", "cal.csv"), 5 * 1024 * 1024 + 1);
    checkInvalid(base);
    save("cal.csv", "PRIVATE");
    checkInvalid(base);
  });
  it("offers a small CLI with help, usage and no accidental report output", () => {
    expect(run("--help").stdout).toContain("Usage: node src/monthly.ts");
    expect(run().status).toBe(2);
    expect(run("PRIVATE.json", "other").stdout).toBe("");
  });
});
