import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../", import.meta.url);
const read = path => readFileSync(new URL(path, root), "utf8");
const load = name => JSON.parse(read("integrations/" + name + ".json"));
const times = (calendar, id) => calendar.items
  .filter(e => e.extendedProperties.private.call_id === id && e.status === "confirmed")
  .map(e => new Date(e.start.dateTime).toISOString().slice(11, 16)).join(" + ") || "—";

for (const provider of ["vapi", "retell"]) {
  test(provider + " reproduces the reported failures and recheck", () => {
    for (const corrected of [false, true]) {
      const args = ["src/cli.ts", "integrations/" + provider + ".json",
        "integrations/google" + (corrected ? "-reconciled" : "") + ".json"];
      if (!corrected) args.push("--review");
      const result = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8" });
      assert.equal(result.status, corrected ? 0 : 1, result.stderr);
      if (corrected) {
        const { review, counts, events } = JSON.parse(result.stdout);
        assert.deepEqual([review, counts.matched, events], [0, 5, 4]);
      } else {
        const rows = result.stdout.trim().split(/\r?\n/).slice(1);
        assert.deepEqual(rows.map(row => row.split(",").slice(0, 3).join(",")),
          ['"2","","missing"', '"3","2|3","duplicate"', '"4","4","shifted"']);
      }
    }
  });
}

for (const fr of [false, true]) {
  const suffix = fr ? ".fr.md" : ".md";
  test("published audit rows and contact path " + suffix, () => {
    const audit = read("audit" + suffix);
    const home = read("README" + suffix);
    const rows = audit.split("\n").filter(row => row.startsWith("| a0"))
      .map(row => row.split("|").slice(1, -1).map(cell => cell.trim()));
    const labels = fr ? ["Conforme","Absent","Doublon","Décalé","Conforme"]
      : ["Match","Missing","Duplicate","Shifted","Match"];
    assert.deepEqual(rows, load("retell").map((call, index) => {
      const id = call.call_id;
      const start = call.call_analysis.custom_analysis_data.slotparity_promised_at;
      return [id, start ? new Date(start).toISOString().slice(11, 16) : "—",
        times(load("google"), id), labels[index], times(load("google-reconciled"), id)];
    }));
    assert.ok(home.includes("](audit" + suffix + ")"));
    for (const [, path] of audit.matchAll(/\]\(([^)]+)\)/g)) {
      if (!path.includes(":")) assert.ok(existsSync(new URL(path, root)), path);
    }
    for (const page of [home, audit]) {
      const contact = new URL(page.match(/\]\((mailto:[^)]+)\)/)[1]);
      assert.equal(contact.pathname, "adamzeraiki+slotparity@gmail.com");
      assert.match(contact.searchParams.get("subject"), /SlotParity/);
      assert.ok([...contact.searchParams.keys()].every(k => ["subject", "body"].includes(k)));
      if (page === home) assert.equal(contact.searchParams.get("body").split("\r\n").length, 3);
    }
  });
}
