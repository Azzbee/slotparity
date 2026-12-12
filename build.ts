import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const read = (path: string) => readFileSync(path, "utf8");
const bundle = execFileSync(
  "bun",
  ["build", "src/browser.ts", "--target=browser", "--format=iife", "--minify"],
  { encoding: "utf8" },
);
const kit = readFileSync("public/pack/slotparity-40.zip").toString("base64");
const js = bundle
  .replace("__KIT__", () => kit)
  .replace(/<\/script/gi, "<\\/script");
const digest = createHash("sha256").update(js).digest("base64");
const html = read("public/index.html")
  .replace(
    '<html lang="en">',
    () => '<html lang="en">\n<!--\n' + read("LICENSE").trim() + "\n-->",
  )
  .replace("/*__CSS__*/", () => read("public/style.css"))
  .replace("/*__JS__*/", () => js)
  .replace("__HASH__", digest);
if (
  /__(KIT|HASH|CSS|JS)__/.test(html) ||
  !html.includes(kit) ||
  !html.includes("<script>" + js + "</script>")
)
  throw Error("Check template markers");
mkdirSync("dist", { recursive: true });
writeFileSync("dist/index.html", html);
writeFileSync("SlotParity.html", html);
console.log(
  "Built SlotParity as one self-contained HTML file. SHA-256:",
  createHash("sha256").update(html).digest("hex"),
);
