import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const read = (path: string) => readFileSync(path, "utf8");
const minify = (entry: string) =>
  execFileSync(
    "bun",
    ["build", entry, "--target=browser", "--format=iife", "--minify"],
    { encoding: "utf8" },
  )
    .replaceAll("\r\n", "\n")
    .trim();
const js = minify("src/network-browser.ts").replace(
  /<\/script/gi,
  "<\\/script",
);
const css = minify("public/network.css");
const hash = (text: string) =>
  createHash("sha256").update(text).digest("base64");
const html = read("public/network.html")
  .replace(
    '<html lang="en">',
    () => '<html lang="en">\n<!--\n' + read("LICENSE").trim() + "\n-->",
  )
  .replace("/*__CSS__*/", () => css)
  .replace("/*__JS__*/", () => js)
  .replace("__CSS_HASH__", hash(css))
  .replace("__JS_HASH__", hash(js));
if (
  !js ||
  !css ||
  /__(?:JS|CSS)(?:_HASH)?__/.test(html) ||
  Buffer.byteLength(html) > 90000
)
  throw new Error("Check offline template, bundle and file size.");
writeFileSync("SlotParity-Network.html", html);
console.log(
  "SlotParity Network",
  Buffer.byteLength(html),
  "bytes",
  createHash("sha256").update(html).digest("hex"),
);
