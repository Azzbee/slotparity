import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cases, replayBatch } from "../src/pack.ts";
import { runSuite } from "./replay.mjs";
test("the public replay CLI reproduces all 40 unique expected outcomes", () => {
  const r = spawnSync(process.execPath, ["check/replay.mjs", "--json"], {
    encoding: "utf8",
  });
  assert.equal(r.status, 0);
  const d = JSON.parse(r.stdout);
  assert.deepEqual(d, runSuite());
  assert.equal(d.exceptions, 30);
  assert.equal(new Set(d.outcomes.map((x) => x.id)).size, 40);
});
test("fails if an expected label, CSV snapshot or control is altered", () => {
  const c = structuredClone(cases);
  c[0].status = "matched";
  assert.throws(() => runSuite(c), /isolated/);
  const d = structuredClone(cases);
  d[30].calendar = d[30].calendar
    .split("\r\n")
    .filter((l) => !l.startsWith("CTRL"))
    .join("\r\n");
  assert.throws(() => runSuite(d), /control/);
  const b = replayBatch();
  b.expected = b.expected.replace("SP-01,missing", "SP-01,matched");
  assert.throws(() => runSuite(cases, b));
});
test("invalid options fail without echoing arguments", () => {
  const r = spawnSync(process.execPath, ["check/replay.mjs", "private-file"], {
    encoding: "utf8",
  });
  assert.equal(r.status, 2);
  assert.equal(r.stdout, "");
  assert.doesNotMatch(r.stderr, /private-file/);
});
