import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { networkAudit } from "../src/network.ts";

const time = (hour: string) => "2027-01-05T" + hour + "Z";
const call = (id = "c1", promisedAt = time("09:00")) => ({
  callId: id,
  site: "s1",
  promisedAt,
});
const event = (
  id = "e1",
  startsAt = time("09:00"),
  endsAt = time("10:00"),
) => ({
  callId: "c1",
  eventId: id,
  site: "s1",
  resource: "bay1",
  status: "confirmed",
  startsAt,
  endsAt,
});
const inspect = (events: unknown[], calls: unknown[] = [call()]) =>
  networkAudit(JSON.stringify({ calls, events }));
const example = (suffix = "") =>
  readFileSync(
    new URL("../integrations/network" + suffix + ".json", import.meta.url),
    "utf8",
  );

describe("multi-site bookings", () => {
  it("finds two problems invisible to a start-time-only check", () => {
    expect(networkAudit(example())).toEqual({
      calls: 3,
      events: 3,
      matchedStarts: 3,
      bookingIssues: [],
      wrongSite: [{ callRecord: 1, eventRecord: 1 }],
      overlapGroups: [[2, 3]],
      requiresReview: true,
    });
    const corrected = example("-corrected");
    expect(JSON.parse(corrected).calls).toEqual(JSON.parse(example()).calls);
    expect(networkAudit(corrected)).toEqual({
      calls: 3,
      events: 3,
      matchedStarts: 3,
      bookingIssues: [],
      wrongSite: [],
      overlapGroups: [],
      requiresReview: false,
    });
  });
  it("joins by token and emits only one-based record numbers, never source fields", () => {
    const report = inspect(
      [
        { ...event(), callId: "PRIVATE", site: "S1" },
        { ...event("e2"), status: "cancelled" },
      ],
      [call(), call("PRIVATE")],
    );
    expect(report.wrongSite).toEqual([{ callRecord: 2, eventRecord: 1 }]);
    expect(report.bookingIssues).toEqual([
      { callRecord: 1, eventRecords: [2], status: "cancelled" },
    ]);
    expect(JSON.stringify(report)).not.toMatch(/PRIVATE|S1|s1|2027|bay1|e2/);
  });
  it("classifies an empty event snapshot as missing", () => {
    const report = inspect([]);
    expect(report.requiresReview).toBe(true);
    expect(report.bookingIssues).toEqual([
      { callRecord: 1, eventRecords: [], status: "missing" },
    ]);
  });
  it("does not reserve cancelled or tentative resources and preserves uncertain labels", () => {
    for (const status of ["cancelled", "tentative"]) {
      const report = inspect(
        [
          { ...event(), status, site: "s2" },
          { ...event("e2"), site: "s2", callId: "c2" },
        ],
        [call(), { ...call("c2"), site: "s2" }],
      );
      expect(report.bookingIssues).toEqual([
        {
          callRecord: 1,
          eventRecords: [1],
          status: status === "tentative" ? "uncertain" : status,
        },
      ]);
      expect(report.wrongSite).toEqual([]);
      expect(report.overlapGroups).toEqual([]);
      expect(report.requiresReview).toBe(true);
    }
  });
  it("a cancelled hold can coexist with a correctly released final appointment", () => {
    expect(
      inspect([{ ...event(), status: "cancelled", site: "s2" }, event("e2")])
        .requiresReview,
    ).toBe(false);
    expect(
      inspect([{ ...event(), status: "tentative" }, event("e2")])
        .requiresReview,
    ).toBe(true);
  });
  it("reports all confirmed events even if the basic join was ambiguous or an orphan", () => {
    const report = inspect([
      event(),
      { ...event("e2"), site: "s2" },
      { ...event("e3"), callId: "unknown" },
    ]);
    expect(report.bookingIssues).toEqual([
      { callRecord: 1, eventRecords: [1, 2], status: "duplicate" },
      { callRecord: null, eventRecords: [3], status: "orphan" },
    ]);
    expect(report.wrongSite).toEqual([{ callRecord: 1, eventRecord: 2 }]);
    expect(report.overlapGroups).toEqual([[1, 3]]);
  });
  it("compares absolute instants including offsets and nanoseconds before 1970", () => {
    const t = "1969-12-31T23:59:59.";
    const report = inspect(
      [event("e1", t + "000000001Z", t + "000000002Z")],
      [call("c1", "1970-01-01T00:59:59.000000001+01:00")],
    );
    expect(report.requiresReview).toBe(false);
    expect(
      inspect(
        [event("e1", t + "000000001Z", t + "000000002Z")],
        [call("c1", t + "000000002Z")],
      ).bookingIssues[0]?.status,
    ).toBe("shifted");
  });
});

describe("single-capacity collision groups", () => {
  it("compares half-open intervals on the event site, with a one-nanosecond boundary", () => {
    const a = event("a", time("08:50"), "2027-01-05T10:00:00+01:00");
    const b = event("b");
    expect(inspect([a, b]).overlapGroups).toEqual([]);
    a.endsAt = time("09:00:00.000000001");
    expect(inspect([a, b]).overlapGroups).toEqual([[1, 2]]);
    expect(inspect([a, { ...b, site: "s2" }]).overlapGroups).toEqual([]);
    expect(inspect([a, { ...b, resource: "bay2" }]).overlapGroups).toEqual([]);
  });
  it("retains nested, transitive and equal-start rows and returns separate components in evidence order", () => {
    const rows = [
      ["11:00", "12:00"],
      ["09:45", "10:10"],
      ["09:00", "09:05"],
      ["11:00", "11:05"],
      ["09:00", "09:50"],
      ["10:00", "10:20"],
      ["10:20", "11:00"],
    ].map(([a, b], i) => event("e" + i, time(a!), time(b!)));
    expect(inspect(rows).overlapGroups).toEqual([
      [1, 4],
      [2, 3, 5, 6],
    ]);
  });
  it("matches an independent pairwise graph on randomised snapshots", () => {
    let seed = 8391;
    const random = (max: number) => {
      seed = (seed * 16807) % 2147483647;
      return seed % max;
    };
    const stamp = (n: number) => new Date(n * 60000).toISOString();
    for (let trial = 0; trial < 40; trial++) {
      const rows = Array.from({ length: 36 }, (_, i) => {
        const start = random(150);
        return {
          ...event("e" + i, stamp(start), stamp(start + 1 + random(45))),
          site: "s" + random(2),
          resource: "r" + random(3),
          status: random(4) ? "confirmed" : "cancelled",
        };
      });
      const ids = rows.map((_, i) => i);
      rows.forEach((a, i) =>
        rows.forEach((b, j) => {
          if (
            i >= j ||
            a.status !== "confirmed" ||
            b.status !== "confirmed" ||
            a.site !== b.site ||
            a.resource !== b.resource ||
            a.startsAt >= b.endsAt ||
            b.startsAt >= a.endsAt
          )
            return;
          const old = ids[j];
          ids.forEach((v, k) => {
            if (v === old) ids[k] = ids[i]!;
          });
        }),
      );
      const expected = [...new Set(ids)]
        .map((id) => ids.flatMap((v, i) => (id === v ? [i + 1] : [])))
        .filter((g) => g.length > 1);
      expect(inspect(rows).overlapGroups).toEqual(expected);
    }
  });
  it("emits linear evidence for a dense collision instead of all pairs", () => {
    const report = inspect(
      Array.from({ length: 25000 }, (_, i) => event("e" + i)),
    );
    expect(report.overlapGroups).toHaveLength(1);
    expect(report.overlapGroups[0]).toHaveLength(25000);
    expect(report.overlapGroups[0]?.at(-1)).toBe(25000);
  }, 12000);
});

describe("fail closed on invalid input", () => {
  it.each([
    "",
    "2027-02-29T00:00Z",
    "2027-01-01T24:00Z",
    "2027-01-01T00:00",
    "0000-01-01T00:00Z",
    "2027-01-01T00:00-00:00",
    "2027-01-01T00:00+14:01",
    "2027-01-01T00:00-10:60",
    "2027-01-01T00:00:00.0000000011Z",
    "PRIVATE",
  ])("rejects malformed or ambiguous timestamps %s", (raw) => {
    expect(() => inspect([event("e1", raw)])).toThrow(/Event 1 startsAt/);
    expect(() => inspect([event("e1", time("09:00"), raw)])).toThrow(
      /Event 1 endsAt/,
    );
    expect(() => inspect([event()], [call("c1", raw)])).toThrow(
      /Call 1 promisedAt/,
    );
  });
  it("rejects zero or negative elapsed durations, including disguised offset changes", () => {
    for (const end of [time("08:59"), "2027-01-05T10:00+01:00"])
      expect(() => inspect([{ ...event(), endsAt: end }])).toThrow(/after/);
  });
  it("rejects missing or extra fields, unknown status, duplicate keys and invalid tokens", () => {
    for (const row of [
      null,
      [],
      {},
      { ...event(), resource: undefined },
      { ...event(), note: "PRIVATE" },
      { ...event(), site: "+PRIVATE" },
      { ...event(), site: "=PRIVATE" },
      { ...event(), status: "deleted" },
      { ...event(), eventId: "name@private.test" },
      { ...event(), callId: "a\nb" },
      { ...event(), resource: "a".repeat(49) },
    ]) {
      expect(() => inspect([row])).toThrow();
    }
    expect(() => inspect([event(), event()])).toThrow(/eventId/);
    expect(() => inspect([event()], [call(), call()])).toThrow(/callId/);
    expect(() => inspect([], [])).toThrow(/calls/);
    expect(() => inspect(Array(25001).fill(null))).toThrow(/events/);
    expect(() => networkAudit(" ".repeat(10 * 1024 * 1024 + 1))).toThrow(
      /10 MiB/,
    );
    expect(() =>
      networkAudit(example().replace('"calls"', '"calls":[], "calls"')),
    ).toThrow(/Duplicate/);
    expect(() =>
      networkAudit(example().replace('"site"', '"s\\u0069te":"s3", "site"')),
    ).toThrow(/Duplicate/);
    expect(() =>
      networkAudit('{"PRIVATE":"data", ' + example().slice(1)),
    ).toThrow(/documented fields/);
    expect(() => networkAudit('{"PRIVATE": BAD}')).toThrow(/^Invalid JSON\.$/);
  });
});

describe("command line", () => {
  const run = (...args: string[]) =>
    spawnSync("node", ["src/network.ts", ...args], {
      cwd: new URL("../", import.meta.url),
      encoding: "utf8",
      timeout: 10000,
    });
  it("distinguishes review, clean, invalid and help", () => {
    for (const suffix of ["", "-corrected"]) {
      const result = run("integrations/network" + suffix + ".json");
      expect(result.status).toBe(suffix ? 0 : 1);
      expect(result.stderr).toBe("");
      expect(JSON.parse(result.stdout)).toEqual(networkAudit(example(suffix)));
    }
    for (const args of [
      [],
      ["PRIVATE.json"],
      ["integrations/network.json", "PRIVATE"],
      ["integrations/google.json"],
    ]) {
      const result = run(...args);
      expect(result.status).toBe(2);
      expect(result.stdout).toBe("");
      expect(result.stderr).not.toContain("PRIVATE");
    }
    expect(run("--help").status).toBe(0);
  });
});
