/** Bilingual booking diagram. Both the labels and bar geometry use the tested fixtures. */
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { networkAudit } from "../src/network-core.ts";
const files = ["network", "network-corrected"].map((n) =>
  readFileSync("integrations/" + n + ".json", "utf8"),
);
const [{ calls, events }, fixed] = files.map((v) => JSON.parse(v));
const [actual, clear] = files.map((v) => networkAudit(v));
assert.deepEqual(actual, {
  calls: 3,
  events: 3,
  matchedStarts: 3,
  bookingIssues: [],
  wrongSite: [{ callRecord: 1, eventRecord: 1 }],
  overlapGroups: [[2, 3]],
  requiresReview: true,
});
assert.deepEqual(fixed.calls, calls);
assert.deepEqual({ ...clear, wrongSite: [], overlapGroups: [] }, clear);
assert.equal(clear.requiresReview, false);
assert.equal(fixed.events[0].site, "s1");
assert.equal(fixed.events[2].resource, "bay2");
assert.deepEqual(
  events.map((e) => e.resource),
  ["bay1", "bay1", "bay1"],
);
assert.deepEqual(
  events.map((e) => e.site),
  ["s2", "s1", "s1"],
);
assert.deepEqual(
  calls.map((c) => c.site),
  ["s1", "s1", "s1"],
);
const times = events.map((e) =>
  [e.startsAt, e.endsAt].map((d) => Date.parse(d)),
);
const start = times[1][0],
  overlap = (times[1][1] - times[2][0]) / 60000;
assert.deepEqual(
  times.map((t) => t.map((u) => (u - start) / 60000)),
  [
    [-60, -30],
    [0, 30],
    [15, 45],
  ],
);
const x = (t) => 245 + ((t - start) / 60000) * 11;
const time = (t) => new Date(t).toISOString().slice(11, 16);
const make = (fr) => {
  const label = fr ? "Appel" : "Call";
  const txt = (
    a,
    b,
    s,
    size = 21,
    color = "#153147",
    weight = 500,
    anchor = "start",
  ) =>
    '<text x="' +
    a +
    '" y="' +
    b +
    '" fill="' +
    color +
    '" font-size="' +
    size +
    '" font-weight="' +
    weight +
    '" text-anchor="' +
    anchor +
    '">' +
    s +
    "</text>";
  const rect = (a, b, w, h, c, r = 8) =>
    '<rect x="' +
    a +
    '" y="' +
    b +
    '" width="' +
    w +
    '" height="' +
    h +
    '" rx="' +
    r +
    '" fill="' +
    c +
    '"/>';
  const heading = fr
    ? "Trois horaires justes. Deux écarts."
    : "Three correct times. Two issues.";
  const top =
    txt(
      32,
      42,
      "SLOTPARITY    /    " +
        (fr ? "EXEMPLE FICTIF" : "FICTIONAL EXAMPLE") +
        "    ·    UTC",
      15,
      "#a4e5d7",
      700,
    ) + txt(32, 87, heading, 34, "#ffffff", 700);
  const one =
    txt(32, 154, label + " 1", 22, "#153147", 700) +
    txt(32, 182, time(times[0][0]), 19, "#425c72") +
    rect(245, 124, 228, 70, "#e2f5ee") +
    txt(262, 151, fr ? "Site annoncé" : "Promised branch", 16, "#135e54") +
    txt(262, 178, "Site 1", 22, "#094e47", 700) +
    txt(496, 168, "→", 26, "#345367", 600, "middle") +
    rect(518, 124, 228, 70, "#ffede3") +
    txt(535, 151, fr ? "Site réservé" : "Booked branch", 16, "#942f0d") +
    txt(535, 178, "Site 2", 22, "#862e0c", 700);
  let clock = "";
  for (let i = 0; i < 4; i++) {
    const t = start + i * 900000;
    clock +=
      rect(x(t) - 0.5, 274, 1, 118, "#b2c4cd", 0) +
      txt(x(t), 263, time(t), 17, "#445e73", 500, "middle");
  }
  const band = rect(x(times[2][0]), 272, overlap * 11, 127, "#ffdbbd", 0);
  const jobs = times
    .slice(1)
    .map(([a, b], i) => {
      const y = 281 + i * 60;
      return (
        txt(32, y + 20, label + " " + (i + 2), 20, "#153147", 700) +
        txt(
          32,
          y + 43,
          fr ? "Site 1 · Poste 1" : "Site 1 · Bay 1",
          16,
          "#405c73",
        ) +
        rect(x(a), y, x(b) - x(a), 44, i ? "#174561" : "#076b62") +
        txt(x(a) + 18, y + 29, time(a) + " – " + time(b), 19, "#fff", 700)
      );
    })
    .join("");
  const note =
    txt(
      32,
      447,
      fr ? "Un seul poste pour deux véhicules" : "One bay for two vehicles",
      20,
      "#153147",
      700,
    ) +
    txt(
      739,
      447,
      fr ? overlap + " min de chevauchement" : overlap + " min overlap",
      20,
      "#992f10",
      700,
      "end",
    );
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="480" viewBox="0 0 800 480" role="img" aria-labelledby="name" font-family="Arial, Helvetica, sans-serif"><title id="name">' +
    heading +
    "</title>" +
    rect(0, 0, 800, 480, "#f5f8fa", 15) +
    rect(0, 0, 800, 110, "#102d44", 15) +
    rect(0, 85, 800, 25, "#102d44", 0) +
    top +
    one +
    rect(32, 213, 728, 1, "#d1dce4", 0) +
    clock +
    band +
    jobs +
    note +
    "</svg>\n"
  );
};
for (const lang of ["en", "fr"]) {
  const path = "examples/branches-" + lang + ".svg",
    value = make(lang === "fr");
  if (process.argv.includes("--write")) writeFileSync(path, value);
  assert.equal(readFileSync(path, "utf8"), value);
}
console.log(
  "Verified both branch diagrams against the original and corrected examples.",
);
