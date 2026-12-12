import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { JSDOM, VirtualConsole } from "jsdom";
import { networkAudit } from "../src/network-core.ts";

const html = readFileSync("SlotParity-Network.html", "utf-8");
const fixture = (fixed = false) =>
  readFileSync(
    "integrations/network" + (fixed ? "-corrected" : "") + ".json",
    "utf-8",
  );
const flush = () => new Promise((resolve) => setImmediate(resolve));

function setup(t) {
  const blobs = [],
    files = [],
    errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (e) => errors.push(String(e)));
  const dom = new JSDOM(html, {
    url: "file:///SlotParity-Network.html",
    virtualConsole,
    runScripts: "dangerously",
    beforeParse(w) {
      w.TextDecoder = TextDecoder;
      w.TextEncoder = TextEncoder;
      w.URL.createObjectURL = (blob) => {
        blobs.push(blob);
        return "blob:local";
      };
      w.URL.revokeObjectURL = () => {};
      w.HTMLAnchorElement.prototype.click = function () {
        files.push(this.download);
      };
      w.fetch = () => errors.push("fetch");
      w.XMLHttpRequest.prototype.open = () => errors.push("xhr");
    },
  });
  const w = dom.window,
    d = w.document,
    $ = (k) => d.getElementById(k);
  const upload = async (data, name = "PRIVATE.json") => {
    const file =
      typeof data?.arrayBuffer === "function" ? data : new w.File([data], name);
    Object.defineProperty($("snapshot"), "files", {
      value: [file],
      configurable: true,
    });
    $("snapshot").dispatchEvent(new w.Event("change"));
    await flush();
  };
  const save = async () => {
    $("save").click();
    return JSON.parse(await blobs.at(-1).text());
  };
  t.after(() => {
    w.close();
    assert.deepEqual(errors, []);
  });
  return { w, d, $, blobs, files, upload, save };
}

test("single file with hashed CSP, no external inputs and unique IDs", (t) => {
  const { d } = setup(t);
  assert.ok(Buffer.byteLength(html) < 90000);
  const csp = d.querySelector(
    "meta[http-equiv=Content-Security-Policy]",
  ).content;
  for (const tag of ["script", "style"]) {
    const blocks = d.querySelectorAll(tag);
    assert.equal(blocks.length, 1);
    const digest = createHash("sha256")
      .update(blocks[0].textContent)
      .digest("base64");
    assert.ok(csp.includes(tag + "-src 'sha256-" + digest + "'"));
  }
  for (const kind of [
    "default-src",
    "connect-src",
    "form-action",
    "base-uri",
    "object-src",
  ])
    assert.ok(csp.includes(kind + " 'none'"));
  assert.doesNotMatch(csp, /unsafe|https?:|\*/);
  assert.equal(
    d.querySelectorAll("[src], [href], [style], link, form, iframe").length,
    0,
  );
  const ids = Array.from(d.querySelectorAll("[id]"), (el) => el.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("sample and recheck use actual CLI outputs in both languages", async (t) => {
  const { $, d, save, files } = setup(t);
  assert.equal($("matched").textContent, "3 / 3");
  assert.equal($("wrong").textContent, "1");
  assert.equal($("overlap").textContent, "1");
  assert.equal($("site1").textContent, "Site 2 · Bay 1");
  assert.equal($("site3").textContent, "Site 1 · Bay 1");
  assert.equal($("imported").hidden, true);
  assert.deepEqual(await save(), {
    source: "synthetic-original",
    ...networkAudit(fixture()),
  });
  $("fr").click();
  assert.equal(d.documentElement.lang, "fr");
  assert.equal($("fr").getAttribute("aria-pressed"), "true");
  assert.equal($("site1").textContent, "Site 2 · Poste 1");
  $("fix").click();
  assert.equal($("fix").hidden, true);
  assert.equal($("site1").textContent, "Site 1 · Poste 1");
  assert.equal($("site3").textContent, "Site 1 · Poste 2");
  assert.equal($("verdict").textContent, "Aucune alerte");
  assert.deepEqual(await save(), {
    source: "synthetic-corrected",
    ...networkAudit(fixture(true)),
  });
  $("en").click();
  assert.equal($("verdict").textContent, "No flags");
  $("reset").click();
  assert.equal($("overlap").textContent, "1");
  assert.deepEqual(files, [
    "slotparity-original.json",
    "slotparity-corrected.json",
  ]);
});

test("import enters its own view with no sample chart, IDs, file name or clock values in the output", async (t) => {
  const { upload, save, $, d, files } = setup(t);
  const raw = fixture()
    .replaceAll('"c1"', '"PRIVATE"')
    .replaceAll("2027-01-05", "2031-02-11");
  await upload(raw);
  assert.equal($("demo").hidden, true);
  assert.equal($("imported").hidden, false);
  assert.equal($("rows").childElementCount, 2);
  assert.equal($("origin").textContent, "Imported snapshot");
  assert.doesNotMatch(d.body.textContent, /PRIVATE|2031-02-11/);
  const report = await save();
  assert.deepEqual(report, { source: "imported", ...networkAudit(raw) });
  assert.deepEqual(files, ["slotparity-imported.json"]);
  $("fr").click();
  assert.equal($("demo").hidden, true);
  assert.match($("rows").textContent, /Mauvais site/);
  assert.equal($("origin").textContent, "Données importées");
  await upload(fixture(true));
  assert.equal($("rows").childElementCount, 0);
  assert.equal($("verdict").textContent, "Aucune alerte");
  $("sample").click();
  assert.equal($("demo").hidden, false);
  assert.equal($("imported").hidden, true);
});

test("bad input replaces previous results and never leaks details", async (t) => {
  const { upload, $, d, files } = setup(t);
  for (const [data, name] of [
    ["PRIVATE"],
    [fixture(), "PRIVATE.csv"],
    [""],
    [new Uint8Array([0xff])],
    [JSON.stringify({ ...JSON.parse(fixture()), name: "PRIVATE" })],
    [
      {
        name: "PRIVATE.json",
        size: 10485761,
        arrayBuffer: () => assert.fail(),
      },
    ],
  ]) {
    await upload(data, name);
    assert.equal($("report").hidden, true);
    assert.equal($("demo").hidden, true);
    assert.match($("notice").textContent, /rejected/);
    assert.doesNotMatch(d.body.textContent, /PRIVATE/);
    $("save").click();
    assert.equal(files.length, 0);
  }
  $("fr").click();
  assert.match($("notice").textContent, /rejeté/);
  $("clear").click();
  assert.equal($("clear").hidden, true);
  assert.equal($("rows").childElementCount, 0);
});

test("an older load cannot replace a newer snapshot or a cleared view", async (t) => {
  const { upload, $ } = setup(t);
  for (const id of ["clear", "fix", "sample"]) {
    let resolve;
    await upload({
      name: "local.json",
      size: 1000,
      arrayBuffer: () => new Promise((r) => (resolve = r)),
    });
    assert.match($("notice").textContent, /Reading/);
    $(id).click();
    resolve(new TextEncoder().encode(fixture()));
    await flush();
    assert.equal($("imported").hidden, true);
    assert.equal($("report").hidden, id === "clear");
  }
});

test("truncated screen retains all records in a redacted download", async (t) => {
  const { upload, save, $, blobs } = setup(t);
  const data = JSON.parse(fixture());
  data.events = [];
  data.calls = Array.from({ length: 35 }, (_, i) => ({
    ...data.calls[0],
    callId: "PRIVATE" + i,
  }));
  await upload(JSON.stringify(data));
  assert.equal($("rows").childElementCount, 25);
  assert.equal($("basic").textContent, "35");
  assert.match($("remaining").textContent, /25 of 35/);
  const result = await save();
  assert.equal(result.bookingIssues.length, 35);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE/);
  $("download").click();
  assert.deepEqual(
    JSON.parse(await blobs.at(-1).text()),
    JSON.parse(fixture()),
  );
});
