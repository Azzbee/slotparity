import { describe, expect, it } from "vitest";
import { audit } from "../src/audit.ts";
import { cases, packCsv, replayBatch } from "../src/pack.ts";

// The worksheet is an all-quoted CSV. Embedded commas, quotes and CRLFs must remain inside cells.
function readWorksheet(input: string): string[][] {
  const pattern = /"((?:[^"]|"")*)"(,|\r\n)/gy;
  const records: string[][] = [];
  let row: string[] = [];
  while (pattern.lastIndex < input.length) {
    const m = pattern.exec(input);
    if (!m || m[1] === undefined) throw new Error("Malformed worksheet CSV");
    row.push(m[1].replaceAll('""', '"'));
    if (m[2] === "\r\n") {
      records.push(row);
      row = [];
    }
  }
  if (row.length) throw new Error("Partial worksheet row");
  return records;
}

describe("SlotParity rehearsal", () => {
  it("ships 40 stable IDs and eight balanced categories", () => {
    expect(cases.map((c) => c.id)).toEqual(
      Array.from(
        { length: 40 },
        (_, i) => "SP-" + String(i + 1).padStart(2, "0"),
      ),
    );
    expect(new Set(cases.map((c) => c.title)).size).toBe(40);
    expect(new Set(cases.map((c) => c.scenario)).size).toBe(40);
    const categories = new Set(cases.map((c) => c.category));
    expect(categories.size).toBe(8);
    for (const name of categories) {
      expect(cases.filter((c) => c.category === name)).toHaveLength(5);
    }
  });

  it.each(cases)("$id $title returns $status", (c) => {
    const result = audit(c.calls, c.calendar);
    expect(result.rows.find((row) => row.callId === c.id)?.status).toBe(
      c.status,
    );
    const extras = result.rows.filter((row) => row.callId !== c.id);
    expect(extras).toHaveLength(c.status === "orphan" ? 1 : 0);
    for (const extra of extras) {
      expect(extra.status).toBe("matched");
      expect(extra.callId).toBe(c.id.replace("SP-", "CTRL-"));
    }
  });

  it("reconciles all targets in one snapshot without counting helper calls", () => {
    const batch = replayBatch();
    const result = audit(batch.calls, batch.calendar);
    expect(result.calls).toBe(37);
    expect(result.events).toBe(42);
    expect(result.rows).toHaveLength(40);
    expect(result.counts).toEqual({
      matched: 10,
      duplicate: 5,
      uncertain: 5,
      orphan: 3,
      missing: 4,
      cancelled: 3,
      unexpected: 4,
      shifted: 6,
    });
    const lines = result.rows.map((r) => r.callId + "," + r.status).sort();
    expect(batch.expected).toBe(["call_id,status", ...lines, ""].join("\r\n"));
  });

  it("keeps all 14 columns, preserves replay bytes and leaves live observations blank", () => {
    const sheet = packCsv();
    const rows = readWorksheet(sheet);
    expect(rows).toHaveLength(41);
    expect(rows[0]?.slice(0, 3)).toEqual(["case_id", "category", "title"]);
    for (const row of rows) {
      expect(row).toHaveLength(14);
      for (const value of row)
        expect(value).not.toMatch(/^\s*[=+@\-＝＋＠－]/u);
    }
    cases.forEach((c, i) => {
      expect(rows[i + 1]).toEqual([
        c.id,
        c.category,
        c.title,
        c.scenario,
        c.status,
        c.expected,
        "",
        "",
        "",
        "",
        "",
        "",
        c.calls,
        c.calendar,
      ]);
    });
    expect(sheet).toBe(packCsv());
  });
});
