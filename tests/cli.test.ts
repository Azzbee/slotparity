import { expect, describe, it } from "vitest";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const project = resolve(dirname(fileURLToPath(import.meta.url)), "..");
function run(...args: string[]) {
  return spawnSync("node", ["src/cli.ts", ...args], {
    cwd: project,
    encoding: "utf8",
    timeout: 10000,
  });
}

describe("offline CLI", () => {
  it("returns JSON and code 0 when a complete sample reconciles", () => {
    const result = run(
      "integrations/retell.json",
      "integrations/google-reconciled.json",
    );
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      review: 0,
      calls: 5,
      events: 4,
    });
    expect(result.stderr).toEqual("");
  });
  it("returns code 1 with redacted rows for a file requiring review", () => {
    const result = run(
      "integrations/vapi.json",
      "integrations/google.json",
      "--review",
    );
    expect(result.status).toBe(1);
    expect(result.stdout.trim().split("\n")).toHaveLength(4);
    expect(result.stdout).toContain('"3","2|3","duplicate"');
    expect(result.stdout).not.toMatch(/a00|e00|2027/);
  });
  it("supports repeatable runs with independent input file types", () => {
    const args = ["integrations/vapi.json", "integrations/google.json"];
    const first = run(...args);
    const second = run(...args);
    expect(first.status).toBe(1);
    expect(first.stdout).toBe(second.stdout);
    expect(JSON.parse(first.stdout).review).toBe(3);
  });
  it("returns code 2 on usage errors, wrong shape or inaccessible paths without echoing paths", () => {
    for (const args of [
      [],
      ["PRIVATEINPUT.json", "integrations/google.json"],
      ["PRIVATEINPUT.csv", "integrations/google.json", "--oops"],
      ["integrations/google.json", "integrations/retell.json"],
      ["PRIVATEINPUT.txt", "integrations/google.json"],
    ]) {
      const result = run(...args);
      expect(result.status).toBe(2);
      expect(result.stderr).not.toContain("PRIVATEINPUT");
      expect(result.stdout).toBe("");
    }
  });
  it("includes usage information with no file access", () => {
    const result = run("--help");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("--review");
  });
});
