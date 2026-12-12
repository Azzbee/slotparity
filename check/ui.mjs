import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { JSDOM, VirtualConsole } from "jsdom";
const html = readFileSync("dist/index.html", "utf-8");
const csv = readFileSync("public/pack/slotparity-40.zip");
const data = (name) => readFileSync("integrations/" + name + ".json", "utf-8");
const flush = () => new Promise((resolve) => setImmediate(resolve));
function setup(t) {
  const errors = [],
    blobs = [],
    clicks = [];
  const console = new VirtualConsole();
  console.on("jsdomError", (e) => errors.push(String(e)));
  const dom = new JSDOM(html, {
    url: "https://fixture.invalid/",
    runScripts: "dangerously",
    virtualConsole: console,
    beforeParse(w) {
      w.Element.prototype.scrollIntoView = () => {};
      w.TextEncoder = TextEncoder;
      w.TextDecoder = TextDecoder;
      w.HTMLDialogElement.prototype.showModal = function () {
        this.open = true;
      };
      w.HTMLDialogElement.prototype.close = function () {
        this.open = false;
      };
      w.URL.createObjectURL = (blob) => {
        blobs.push(blob);
        return "blob:https://fixture.invalid/1";
      };
      w.URL.revokeObjectURL = () => {};
      w.HTMLAnchorElement.prototype.click = function () {
        clicks.push(this.download);
      };
      w.fetch = () => {
        throw Error("Unexpected request");
      };
    },
  });
  const w = dom.window,
    d = w.document,
    $ = (k) => d.getElementById(k);
  function upload(id, file, name) {
    const node = $(id);
    Object.defineProperty(node, "files", {
      value: [new w.File([file], name)],
      configurable: true,
    });
    node.dispatchEvent(new w.Event("change"));
  }
  function select(id, v) {
    $(id).value = v;
    $(id).dispatchEvent(new w.Event("change"));
  }
  t.after(() => {
    w.close();
    assert.deepEqual(errors, []);
  });
  return { w, d, $, upload, select, clicks, blobs };
}
test("single-file integrity, inline hash, isolation and no external assets", (t) => {
  const { d, w } = setup(t);
  assert.equal(d.scripts.length, 1);
  const sha = createHash("sha256")
    .update(d.scripts[0].textContent)
    .digest("base64");
  const policy = d.querySelector(
    "meta[http-equiv=Content-Security-Policy]",
  ).content;
  assert.ok(policy.includes("script-src 'sha256-" + sha + "'"));
  assert.ok(policy.includes("connect-src 'none'"));
  assert.equal(
    d.querySelectorAll("script[src],iframe,img[src],link[rel=stylesheet],form")
      .length,
    0,
  );
  const ids = Array.from(d.querySelectorAll("[id]"), (el) => el.id);
  assert.equal(ids.length, new Set(ids).size);
  for (const a of d.querySelectorAll("a[href^='#']"))
    assert.ok(d.getElementById(a.hash.slice(1)));
  assert.equal(w.localStorage.length, 0);
});
test("all four demo states are derived from paired snapshots", (t) => {
  const { d, $ } = setup(t);
  for (const [i, name] of [
    "Missing",
    "Duplicate",
    "Wrong day",
    "Matched",
  ].entries()) {
    const b = d.querySelectorAll("[data-scene]")[i];
    b.click();
    assert.equal($("eventBadge").textContent, name);
    assert.equal(d.querySelectorAll("[aria-pressed=true]").length, 1);
    assert.equal($("blocks").children.length, i === 1 ? 2 : 1);
  }
});
test("sample recheck resolves 3 exceptions without altering the source exports", (t) => {
  const { $, d } = setup(t);
  $("sample").click();
  assert.deepEqual(
    [...d.querySelectorAll("#summary strong")].map((e) => +e.textContent),
    [5, 4, 2, 3],
  );
  assert.equal($("reviews").children.length, 3);
  $("swap").click();
  assert.equal($("save").disabled, true);
  assert.match($("reviews").textContent, /No discrepancies/);
  $("swap").click();
  assert.equal($("save").disabled, false);
});
test("40 individual replays, combined totals, filters and pagination", (t) => {
  const { $, select, d } = setup(t);
  assert.equal($("exercise").options.length, 40);
  for (const opt of $("exercise").options) {
    select("exercise", opt.value);
    $("replay").click();
    assert.ok($("runType").textContent.includes(opt.value));
    const status = $("expect").textContent;
    const n = d.querySelectorAll(".review").length;
    if (status === "Matched") assert.equal(n, 0);
    else {
      assert.equal(n, 1);
      assert.equal(d.querySelector(".review strong").textContent, status);
    }
  }
  $("runall").click();
  assert.deepEqual(
    [...d.querySelectorAll("#summary strong")].map((n) => +n.textContent),
    [37, 42, 10, 30],
  );
  assert.equal($("reviews").children.length, 8);
  $("next").click();
  assert.equal($("pg").textContent, "2 of 4");
  $("prev").click();
  select("filter", "duplicate");
  assert.equal($("reviews").children.length, 5);
  assert.equal($("pager").hidden, true);
});
test("bundled ZIP is byte-identical to the inspected pack", async (t) => {
  const { $, blobs, clicks } = setup(t);
  $("kitDownload").click();
  assert.deepEqual(clicks, ["slotparity-40.zip"]);
  assert.deepEqual(Buffer.from(await blobs[0].arrayBuffer()), csv);
});
test("CSV templates round trip to a redacted report", async (t) => {
  const { d, $, blobs, clicks, upload } = setup(t);
  for (const b of d.querySelectorAll("[data-example]")) b.click();
  assert.deepEqual(clicks, ["calls.csv", "calendar.csv"]);
  upload("calls", await blobs[0].text(), "calls.csv");
  upload("events", await blobs[1].text(), "calendar.csv");
  $("run").click();
  await flush();
  assert.equal($("reviews").children.length, 3);
  $("save").click();
  const text = await blobs[2].text();
  assert.match(text, /"3","2\|3","duplicate"/);
  assert.doesNotMatch(text, /a00|e00|2027/);
  $("clear").click();
  assert.equal($("report").hidden, true);
  assert.equal($("reviews").children.length, 0);
  $("run").click();
  assert.match($("error").textContent, /both/);
});
test("mixed JSON workflows use explicit field mapping, not transcript text", async (t) => {
  const { $, upload } = setup(t);
  for (const p of ["vapi", "retell"]) {
    upload("calls", data(p), p + ".json");
    upload("events", data("google"), "google.JSON");
    $("run").click();
    await flush();
    assert.equal($("reviews").children.length, 3);
    upload("events", data("google-reconciled"), "clean.json");
    $("run").click();
    await flush();
    assert.equal($("save").disabled, true);
    assert.match($("reviews").textContent, /No discrepancies/);
  }
});
test("invalid inputs do not leak the rejected cell or leave stale results", async (t) => {
  const { $, upload } = setup(t);
  $("sample").click();
  upload(
    "calls",
    "call_id,outcome,promised_at\nsourcePRIVATE@fake.com,unknown,",
    "bad.csv",
  );
  upload("events", data("google"), "events.json");
  $("run").click();
  await flush();
  assert.equal($("report").hidden, true);
  assert.equal($("error").hidden, false);
  assert.doesNotMatch($("error").textContent, /sourcePRIVATE/);
  assert.match($("error").textContent, /line 2/);
  upload("calls", "x", "x.wav");
  assert.match($("error").textContent, /uncompressed/);
});
test("clearing while files are being decoded invalidates the run", async (t) => {
  const { $, upload } = setup(t);
  upload("calls", data("vapi"), "calls.json");
  upload("events", data("google"), "calendar.json");
  $("run").click();
  $("clear").click();
  await flush();
  assert.equal($("report").hidden, true);
  assert.equal($("run").disabled, false);
});
test("enquiries are nonbinding and only include explicit business selections", async (t) => {
  const { $, select, d, blobs, upload } = setup(t);
  upload("calls", data("vapi"), "customer-PRIVATE.json");
  for (const b of d.querySelectorAll("[data-inquiry]")) {
    b.click();
    select("platform", "Cal.com");
    select("join", "Yes");
    assert.equal($("details").open, true);
    const draft = new URL($("compose").href);
    assert.equal(draft.protocol, "mailto:");
    assert.equal(draft.pathname, "adamzeraiki+slotparity@gmail.com");
    assert.match(draft.searchParams.get("body"), /Cal\.com/);
    assert.doesNotMatch(draft.href, /PRIVATE|a00|e00/);
    assert.match(
      $("requestPrice").textContent,
      b.dataset.inquiry === "single"
        ? /190 one-off/
        : b.dataset.inquiry === "monthly"
          ? /2,000 monthly/
          : /2,500 one-off/,
    );
    $("copy").click();
    await flush();
    assert.equal($("copyText").hidden, false);
    d.querySelector("button.close").click();
  }
  assert.equal(blobs.length, 0);
});
test("selection survives clearing browsers with a live FileList", async (t) => {
  const { w, $, upload } = setup(t);
  const el = $("calls");
  const live = [new w.File([data("retell")], "test.json")];
  Object.defineProperties(el, {
    files: { value: live, configurable: true },
    value: {
      set(v) {
        if (v === "") live.splice(0);
      },
      configurable: true,
    },
  });
  el.dispatchEvent(new w.Event("change"));
  assert.equal(live.length, 0);
  assert.equal($("callName").textContent, "test.json");
  upload("events", data("google"), "events.json");
  $("run").click();
  await flush();
  assert.equal($("reviews").children.length, 3);
  assert.equal($("error").hidden, true);
});
test("the public download matches the test build and carries the use terms", () => {
  assert.equal(readFileSync("SlotParity.html", "utf8"), html);
  assert.ok(html.includes(readFileSync("LICENSE", "utf8").trim()));
});
