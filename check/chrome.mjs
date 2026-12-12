import { test, after, before } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const html = readFileSync("SlotParity.html", "utf-8");
let browser;
before(async () => {
  browser = await chromium.launch({ channel: "chrome" });
});
after(async () => {
  if (browser) await browser.close();
});
for (const width of [375, 820, 1366]) {
  test(
    "Offline interaction in Chrome at " + width + "px",
    { timeout: 30000 },
    async (t) => {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        acceptDownloads: true,
      });
      page.setDefaultTimeout(5000);
      const problems = [];
      page.on("pageerror", (error) => problems.push(error.message));
      page.on("console", (m) => {
        if (m.type() === "error") problems.push(m.text());
      });
      await page.route(/^https?:/, (route) => {
        problems.push("HTTP request from offline file");
        return route.abort();
      });
      t.after(async () => {
        await page.close();
        assert.deepEqual(problems, []);
      });
      await page.setContent(html);
      const fits = async () => {
        const result = await page
          .locator("html")
          .evaluate((n) => [n.scrollWidth, n.clientWidth]);
        assert.ok(
          result[0] <= result[1] + 1,
          "Page width " + result[0] + " exceeds viewport " + result[1],
        );
      };
      await fits();
      await page.locator('[data-scene="SP-06"]').click();
      assert.equal(await page.locator("#blocks span").count(), 2);
      await page.locator("#sample").click();
      assert.equal(await page.locator(".review").count(), 3);
      await page.locator("#swap").click();
      assert.ok(await page.locator("#save").isDisabled());
      await page.locator("#runall").click();
      await page.locator("#filter").selectOption("duplicate");
      assert.equal(await page.locator(".review").count(), 5);
      await fits();
      await page.locator("#calls").setInputFiles("integrations/retell.json");
      await page.locator("#events").setInputFiles("integrations/google.json");
      await page.locator("#run").click();
      await page.locator("#report").waitFor();
      assert.equal(await page.locator(".review").count(), 3);
      const event = page.waitForEvent("download");
      await page.locator("#save").click();
      const file = await event;
      assert.equal(file.suggestedFilename(), "slotparity-all-exceptions.csv");
      const report = readFileSync(await file.path(), "utf8");
      assert.match(report, /duplicate/);
      assert.doesNotMatch(report, /a00|e00|2027/);
      await page.locator("#clear").click();
      assert.ok(await page.locator("#report").isHidden());
      await page.locator('[data-inquiry="monthly"]').click();
      const link = new URL(await page.locator("#compose").getAttribute("href"));
      assert.equal(link.protocol, "mailto:");
      assert.match(link.searchParams.get("subject"), /monthly review/);
      await page.keyboard.press("Escape");
      assert.ok(await page.locator("#details").isHidden());
      await fits();
    },
  );
}
