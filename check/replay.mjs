/** Replay the public synthetic booking suite. No customer files or external services. */
import assert from "node:assert/strict";
import { audit } from "../src/audit.ts";
import { cases, replayBatch } from "../src/pack.ts";

export function runSuite(scenarios = cases, batch = replayBatch()) {
  const baseline = {
    matched: 10,
    shifted: 6,
    duplicate: 5,
    uncertain: 5,
    missing: 4,
    unexpected: 4,
    cancelled: 3,
    orphan: 3,
  };
  assert.equal(scenarios.length, 40);
  const merged = audit(batch.calls, batch.calendar);
  assert.deepEqual(
    [merged.calls, merged.events, merged.rows.length],
    [37, 42, 40],
  );
  assert.deepEqual(merged.counts, baseline);
  const combined = new Map(merged.rows.map((r) => [r.callId, r.status]));
  const outcomes = scenarios.map((s, i) => {
    const id = "SP-" + String(i + 1).padStart(2, "0");
    assert.equal(s.id, id);
    const single = audit(s.calls, s.calendar);
    const target = single.rows.filter((r) => r.callId === id);
    const other = single.rows.filter((r) => r.callId !== id);
    assert.deepEqual(
      other.map((r) => [r.callId, r.status]),
      s.status === "orphan" ? [["CTRL-" + id.slice(3), "matched"]] : [],
      id + " control",
    );
    assert.equal(target.length, 1, id + " target count");
    assert.equal(target[0].status, s.status, id + " isolated check");
    assert.equal(combined.get(id), s.status, id + " batch check");
    return { id, status: s.status };
  });
  const expected = [
    "call_id,status",
    ...outcomes.map(({ id, status }) => id + "," + status),
    "",
  ].join("\r\n");
  assert.equal(batch.expected, expected);
  return {
    mode: "synthetic",
    targets: outcomes.length,
    calls: merged.calls,
    calendarRows: merged.events,
    exceptions: merged.rows.length - merged.counts.matched,
    counts: baseline,
    outcomes,
  };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--json")) {
    console.error("Usage: node check/replay.mjs [--json]");
    process.exitCode = 2;
  } else {
    const report = runSuite();
    console.log(
      args.length
        ? JSON.stringify(report)
        : [
            "SlotParity · synthetic checks",
            report.targets +
              "/40 expected outcomes reproduced individually and in one batch.",
            report.calls +
              " calls, " +
              report.calendarRows +
              " calendar records, " +
              report.exceptions +
              " expected exceptions.",
            "This tests the checker. It does not evaluate a live voice agent.",
          ].join("\n"),
    );
  }
}
