import { test, before, after } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { networkAudit } from "../src/network-core.ts";
let browser;
before(async () => {
  browser = await chromium.launch({ channel: "chrome" });
});
after(async () => {
  await browser?.close();
});
const source = readFileSync("integrations/network.json", "utf8");
const html = readFileSync("SlotParity-Network.html", "utf8");
for (const width of [375, 820, 1440]) {
  test(
    "Network offline Chrome at " + width + "px",
    { timeout: 30000 },
    async (t) => {
      const page = await browser.newPage({
        viewport: { width, height: 930 },
        acceptDownloads: true,
      });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      await page.route(/^https?:/, (route) => {
        errors.push("unexpected request");
        return route.abort();
      });
      page.setDefaultTimeout(5000);
      t.after(async () => {
        await page.close();
        assert.deepEqual(errors, []);
      });
      await page.setContent(html);
      const fits = async () =>
        assert.ok(
          await page
            .locator("html")
            .evaluate((n) => n.scrollWidth <= n.clientWidth + 1),
        );
      const el = (id) => page.locator("#" + id);
      await fits();
      assert.equal(await el("origin").innerText(), "Synthetic sample");
      assert.equal(await el("matched").innerText(), "3 / 3");
      const slots = await page.locator(".slot").evaluateAll((nodes) =>
        nodes.map((n) => {
          const b = n.getBoundingClientRect();
          return [b.x, b.y, b.width, n.scrollWidth <= n.clientWidth + 1];
        }),
      );
      assert.equal(slots.length, 3);
      assert.ok(slots.every((s) => s[3]));
      assert.ok(slots[0][1] < slots[1][1] && slots[1][1] < slots[2][1]);
      assert.ok(
        Math.abs((slots[2][0] - slots[1][0]) / slots[1][2] - 0.5) < 0.02,
      );
      await el("fr").click();
      await fits();
      await el("fix").click();
      assert.equal(await el("verdict").innerText(), "Aucune alerte");
      assert.ok(await el("stripe").isHidden());
      await el("reset").click();
      assert.ok(await el("stripe").isVisible());
      await el("snapshot").setInputFiles({
        name: "PRIVATE.json",
        mimeType: "application/json",
        buffer: Buffer.from(source.replaceAll('"c1"', '"PRIVATE"')),
      });
      await el("imported").waitFor();
      assert.ok(await el("demo").isHidden());
      assert.equal(await page.locator("#rows li").count(), 2);
      assert.doesNotMatch(await page.locator("body").innerText(), /PRIVATE/);
      await fits();
      const file = page.waitForEvent("download");
      await el("save").click();
      const download = await file;
      assert.equal(download.suggestedFilename(), "slotparity-imported.json");
      assert.deepEqual(
        JSON.parse(readFileSync(await download.path(), "utf8")),
        { source: "imported", ...networkAudit(source) },
      );
      await el("snapshot").setInputFiles("integrations/network-corrected.json");
      await page.getByText("Aucune alerte", { exact: true }).waitFor();
      await el("snapshot").setInputFiles({
        name: "PRIVATE.json",
        mimeType: "application/json",
        buffer: Buffer.from("PRIVATE"),
      });
      await page.locator("#notice.error").waitFor();
      assert.ok(await el("report").isHidden());
      assert.doesNotMatch(await page.locator("body").innerText(), /PRIVATE/);
      await el("clear").click();
      await el("sample").click();
      await el("en").click();
      await fits();
      assert.equal(await el("verdict").innerText(), "Review required");
    },
  );
}
