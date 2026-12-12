import { describe, expect, it } from "vitest";
import { audit, toCsv, type AuditResult, type Status } from "../src/audit";

const callsHeader = "call_id,outcome,promised_at";
const calendarHeader = "call_id,event_id,status,starts_at";
const when = "2026-12-15T10:00:00Z";
const other = "2026-12-15T10:01:00Z";
const booked = `x,booked,${when}`;
const confirmed = `x,aa,confirmed,${when}`;
const cancelled = `x,bb,cancelled,${other}`;
const tentative = `x,cc,tentative,${other}`;
const second = `x,dd,confirmed,${other}`;
const clean = "x,not_booked,";

function run(calls: string[], events: string[]): AuditResult {
  return audit(
    [callsHeader, ...calls].join("\n"),
    [calendarHeader, ...events].join("\n"),
  );
}

describe("reconciliation", () => {
  const cases: [string, string, string[], Status][] = [
    ["one confirmed", booked, [confirmed], "matched"],
    ["no row", booked, [], "missing"],
    ["later cancellation", booked, [cancelled], "cancelled"],
    [
      "a cancelled record plus its replacement",
      booked,
      [cancelled, confirmed],
      "matched",
    ],
    ["a replacement at a new time", booked, [second, cancelled], "shifted"],
    ["a shift", booked, [second], "shifted"],
    [
      "two confirmed rows at different times",
      booked,
      [confirmed, second],
      "duplicate",
    ],
    [
      "a double write at the same time",
      booked,
      [confirmed, `x,e,confirmed,${when}`],
      "duplicate",
    ],
    ["a hold", booked, [tentative], "uncertain"],
    [
      "a hold plus an active booking",
      booked,
      [tentative, confirmed],
      "uncertain",
    ],
    ["a hold plus cancellations", booked, [tentative, cancelled], "uncertain"],
    [
      "a hold plus two confirmed events",
      booked,
      [tentative, confirmed, second],
      "duplicate",
    ],
    ["no active booking expected", clean, [], "matched"],
    ["non-booking with a cancellation", clean, [cancelled], "matched"],
    ["non-booking with a hold", clean, [tentative], "uncertain"],
    [
      "non-booking with a promised time",
      `x,not_booked,${when}`,
      [],
      "uncertain",
    ],
    ["non-booking with a confirmed event", clean, [confirmed], "unexpected"],
    [
      "non-booking with both a hold and a confirmed event",
      clean,
      [tentative, second],
      "unexpected",
    ],
    [
      "non-booking with two confirmed events",
      clean,
      [confirmed, second],
      "duplicate",
    ],
    ["unknown call outcome", "x,unknown,", [], "uncertain"],
    [
      "unknown outcome with active event",
      "x,unknown,",
      [confirmed],
      "uncertain",
    ],
    [
      "unknown outcome with two confirmed events",
      "x,unknown,",
      [second, confirmed],
      "duplicate",
    ],
  ];

  it.each(cases)("%s", (_label, call, events, status) => {
    const result = run([call], events);
    expect(result.calls).toBe(1);
    expect(result.events).toBe(events.length);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      callId: "x",
      status,
      promised: call.split(",")[2],
      eventIds: events.map((row) => row.split(",")[1]),
      actual: events.map((row) => row.split(",")[3]),
      reason: expect.stringMatching(/\S/),
      next: expect.stringMatching(/\S/),
    });
    expect(result.counts[status]).toBe(1);
    expect(Object.values(result.counts).reduce((a, b) => a + b, 0)).toBe(1);
  });

  it("uses exact case-sensitive joins, preserves input order and groups multiple orphans once", () => {
    const result = run(
      [booked, "constructor,not_booked,", `Y,booked,${when}`],
      [
        `X,one,confirmed,${when}`,
        `z,two,cancelled,${when}`,
        `X,three,confirmed,${other}`,
        confirmed,
        `Y,four,confirmed,${other}`,
      ],
    );
    expect(result.calls).toBe(3);
    expect(result.events).toBe(5);
    expect(result.rows.map((row) => [row.callId, row.status])).toEqual([
      ["x", "matched"],
      ["constructor", "matched"],
      ["Y", "shifted"],
      ["X", "orphan"],
      ["z", "orphan"],
    ]);
    expect(result.rows[3]).toMatchObject({
      promised: "",
      eventIds: ["one", "three"],
      actual: [when, other],
    });
    expect(result.counts).toEqual({
      matched: 2,
      missing: 0,
      duplicate: 0,
      shifted: 1,
      cancelled: 0,
      unexpected: 0,
      uncertain: 0,
      orphan: 2,
    });
  });

  it("conserves calls, events and counts for many-to-one joins under permutation", () => {
    const calls = Array.from({ length: 400 }, (_, i) => `c${i},booked,${when}`);
    const events = Array.from(
      { length: 1001 },
      (_, i) =>
        `c${(i * 67) % 753},e${i},${["confirmed", "cancelled", "tentative"][i % 3]},${i % 2 ? when : other}`,
    );
    const a = run(calls, events);
    const b = run(calls.toReversed(), events.toReversed());
    const keyed = (report: AuditResult) =>
      Object.fromEntries(report.rows.map((row) => [row.callId, row.status]));
    expect(keyed(a)).toEqual(keyed(b));
    expect(a.counts).toEqual(b.counts);
    expect(a.rows.length).toBe(calls.length + a.counts.orphan);
    expect(a.rows.flatMap((row) => row.eventIds).sort()).toEqual(
      events.map((row) => row.split(",")[1]).sort(),
    );
    expect(Object.values(a.counts).reduce((a, b) => a + b, 0)).toBe(
      a.rows.length,
    );
  });
});

describe("instants", () => {
  it.each([
    ["2026-12-15T11:00+01:00", when],
    ["2026-12-15T00:00:00+05:45", "2026-12-14T18:15Z"],
    ["2028-02-29T23:59:59.4-02:00", "2028-03-01T01:59:59.400000000Z"],
    ["0099-01-01T00:00+14:00", "0098-12-31T10:00Z"],
    ["2000-02-29T00:00-14:00", "2000-02-29T14:00+00:00"],
  ])("matches %s and %s", (a, b) => {
    const report = run([`x,booked,${a}`], [`x,aa,confirmed,${b}`]);
    expect(report.counts.matched).toBe(1);
    expect(report.rows[0]).toMatchObject({ promised: a, actual: [b] });
  });

  it.each([
    ["2026-10-25T02:30:00+02:00", "2026-10-25T02:30:00+01:00"],
    ["2026-12-15T10:00:00.000000001Z", "2026-12-15T10:00:00.000000002Z"],
    ["2026-12-15T10:00Z", "2026-12-15T10:00:01Z"],
  ])("distinguishes %s and %s", (a, b) => {
    expect(run([`x,booked,${a}`], [`x,aa,confirmed,${b}`]).counts.shifted).toBe(
      1,
    );
  });

  it.each([
    "2026-02-29T10:00Z",
    "1900-02-29T10:00Z",
    "2026-02-30T10:00Z",
    "0000-01-01T10:00Z",
    "2026-13-01T10:00Z",
    "2026-00-01T10:00Z",
    "2026-01-00T10:00Z",
    "2026-04-31T10:00Z",
    "2026-12-15T24:00Z",
    "2026-12-15T10:60Z",
    "2026-12-15T10:00:60Z",
    "2026-12-15T10:00:00.1234567890Z",
    "2026-12-15T10:00:00",
    "2026-12-15T10:00-00:00",
    "2026-12-15T10:00+14:01",
    "2026-12-15T10:00-15:00",
    "2026-12-15T10:00+01:60",
    "2026-12-15T10:00+0100",
    "2026-12-15T10:00Z ",
    "12/15/2026",
    "2026-12-15T10:00Z\u2028",
  ])("rejects malformed or ambiguous timestamps %s", (value) => {
    expect(() => run([`x,booked,${value}`], [])).toThrow(
      /Calls CSV, line 2: promised_at/,
    );
    expect(() => run([booked], [`x,a,cancelled,${value}`])).toThrow(
      /Calendar CSV, line 2: starts_at/,
    );
  });
});

describe("input safety", () => {
  it("accepts quoted fields, a UTF-8 BOM, CRLF and an empty calendar with a header", () => {
    const a = audit(
      '\uFEFF"call_id",outcome,"promised_at"\r\n"c:1_A.-","not_booked",""\r\n',
      "\uFEFF" + calendarHeader + "\r\n",
    );
    expect(a.counts.matched).toBe(1);
    expect(a.events).toBe(0);
    expect(a.rows[0]?.callId).toBe("c:1_A.-");
  });

  it.each([
    ["", /Missing header/],
    [callsHeader, /Include at least one/],
    [callsHeader + ",name\n" + booked + ",Private", /Expected header/],
    ["outcome,call_id,promised_at\n" + booked, /Expected header/],
    [callsHeader + "\n\n" + booked, /blank row/],
    [callsHeader + "\n" + booked + "\n\n", /blank row/],
    [callsHeader + "\r" + booked, /line endings/],
    [callsHeader + "\n" + booked + ",unrelated", /exactly 3/],
    [callsHeader + "\nx,unknown", /exactly 3/],
    [callsHeader + '\n"x,booked,', /Unclosed quote/],
    [callsHeader + '\nx",booked,', /Quote inside/],
    [callsHeader + '\n"x"y,booked,', /closing quote/],
    [callsHeader + '\n"x""y",booked,', /call_id/],
    [callsHeader + '\n"x,y",booked,', /call_id/],
    [callsHeader + '\n"x\ny",booked,', /multiline/],
    [callsHeader + "\nx,booked,", /requires promised_at/],
    [callsHeader + "\nx,BOOKED,", /outcome/],
    [callsHeader + "\n" + booked + "\n" + clean, /line 3: Repeated call_id/],
  ] as [string, RegExp][])(
    "rejects malformed call input %#",
    (value, message) => {
      expect(() => audit(value, calendarHeader)).toThrow(message);
    },
  );

  it("rejects malformed calendar files and repeated event IDs, including across calls", () => {
    expect(() => audit(callsHeader + "\n" + booked, "")).toThrow(
      /Calendar CSV, line 1/,
    );
    expect(() => run([booked], ["x,a,cancelled,"])).toThrow(/starts_at/);
    expect(() => run([booked], [`x,a,unknown,${when}`])).toThrow(/status/);
    expect(() => run([booked], [confirmed, confirmed])).toThrow(
      /Calendar CSV, line 3: Repeated event_id/,
    );
    expect(() => run([booked], [confirmed, `y,aa,cancelled,${when}`])).toThrow(
      /Repeated event_id/,
    );
  });

  it.each([
    "",
    "a".repeat(129),
    " =2+2",
    "abc@example.test",
    "=1",
    "+49123",
    "@x",
    "-x",
    "abc/def",
    "a b",
    "a\t",
    "a\u0000",
    "<img>",
    "é",
  ])("rejects unsafe IDs in both tables %#", (bad) => {
    expect(() => run([`${bad},unknown,`], [])).toThrow(/call_id/);
    expect(() => run([booked], [`${bad},a,confirmed,${when}`])).toThrow(
      /call_id/,
    );
    expect(() => run([booked], [`x,${bad},confirmed,${when}`])).toThrow(
      /event_id/,
    );
  });

  it("never echoes a bad row, private field or identifier in errors", () => {
    expect(() => run(["sensitive@example.test,unknown,"], [])).toThrow(
      /^Calls CSV, line 2: call_id must start/,
    );
    expect(() => run(["sensitive@example.test,unknown,"], [])).not.toThrow(
      /sensitive/,
    );
    expect(() => run(["secret,booked,secret"], [])).not.toThrow(/secret/);
    expect(() =>
      run(
        [booked],
        [`x,secret,confirmed,${when}`, `x,secret,cancelled,${when}`],
      ),
    ).not.toThrow(/secret/);
  });

  it("checks byte length before parsing either file, including multibyte input", () => {
    expect(() =>
      audit("x".repeat(5 * 1024 * 1024 + 1), calendarHeader),
    ).toThrow(/Calls CSV exceeds 5 MiB/);
    expect(() =>
      audit(callsHeader + "\n" + booked, "é".repeat(3 * 1024 * 1024)),
    ).toThrow(/Calendar CSV exceeds 5 MiB/);
    expect(() => run(["x".repeat(513)], [])).toThrow(/Row too long/);
  });

  it("accepts 25k rows in each file and rejects one additional record", () => {
    const calls = Array.from(
      { length: 25000 },
      (_, i) => `c${i},booked,${when}`,
    );
    const events = Array.from(
      { length: 25000 },
      (_, i) => `c${i},e${i},confirmed,${when}`,
    );
    expect(run(calls, events).counts.matched).toBe(25000);
    const disjoint = run(
      calls,
      events.map((row) => "other_" + row),
    );
    expect(disjoint.rows.length).toBe(50000);
    expect(disjoint.counts.orphan).toBe(25000);
    expect(disjoint.counts.missing).toBe(25000);
    const retries = run(
      [booked],
      events.map((row) => row.replace(/^c\d+,/, "x,")),
    );
    expect(retries.counts.duplicate).toBe(1);
    expect(retries.rows[0]?.eventIds.length).toBe(25000);
    expect(() => run([...calls, booked], [])).toThrow(/Calls CSV, line 25002/);
    expect(() => run([booked], [...events, confirmed])).toThrow(
      /Calendar CSV, line 25002/,
    );
  });
});

describe("CSV report", () => {
  it("preserves event order and quotes all record cells", () => {
    const csv = toCsv(run([booked], [cancelled, confirmed]));
    expect(csv).toContain(
      "call_id,status,promised_at,event_ids,starts_at,reason,next\r\n",
    );
    expect(csv).toContain(`"x","matched","${when}","bb|aa","${other}|${when}"`);
    expect(csv.endsWith("\r\n")).toBe(true);
  });

  it("escapes quotes and neutralizes formula-like fields for externally constructed records", () => {
    const data = run([booked], [confirmed]);
    const row = data.rows[0];
    if (!row) throw new Error("Missing test fixture");
    row.reason = '=CONCAT("a","b")';
    row.callId = " \t@cmd";
    row.next = 'hello, "world"';
    row.eventIds = ["－formula"];
    const csv = toCsv(data);
    expect(csv).toContain(`"'=CONCAT(""a"",""b"")"`);
    expect(csv).toContain(`"' \t@cmd"`);
    expect(csv).toContain(`"hello, ""world"""`);
    expect(csv).toContain(`"'－formula"`);
  });
});
