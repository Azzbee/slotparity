import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { compareFiles, type LocalExport } from "../src/adapters.ts";

function json(value: unknown): LocalExport {
  return { format: "json", text: JSON.stringify(value) };
}
function csv(text: string): LocalExport {
  return { format: "csv", text };
}
function fixture(name: string): LocalExport {
  return {
    format: "json",
    text: readFileSync(
      new URL("../integrations/" + name + ".json", import.meta.url),
      "utf8",
    ),
  };
}
const at = "2027-01-05T14:00:00Z";
const id = "ref-A";
const retell = {
  call_id: id,
  call_status: "ended",
  call_analysis: {
    call_successful: true,
    custom_analysis_data: {
      slotparity_outcome: "booked",
      slotparity_promised_at: at,
    },
  },
};
const vapi = {
  message: {
    type: "end-of-call-report",
    call: { id },
    artifact: {
      structuredOutputs: {
        field1: { name: "slotparity_outcome", result: "booked" },
        field2: { name: "slotparity_promised_at", result: at },
        other: {
          name: "operator_note",
          result: '{test: "escaped quotes" \\ }',
        },
      },
    },
  },
};
const entry = {
  id: "ref-B",
  status: "confirmed",
  extendedProperties: { private: { call_id: id } },
  start: { dateTime: at },
};
const calendar = { kind: "calendar#events", items: [entry] };
const calendarEmpty = { kind: "calendar#events", items: [] };
const calendarCsv =
  "call_id,event_id,status,starts_at\n" + id + ",ref-B,confirmed," + at;
const callCsv = "call_id,outcome,promised_at\n" + id + ",booked," + at;
const review = (calls: unknown, events: unknown = calendar) =>
  compareFiles(json(calls), json(events));

describe("voice exports", () => {
  it.each(["vapi", "retell"])(
    "reproduces the before and after snapshot using %s",
    (source) => {
      const calls = fixture(source);
      const before = compareFiles(calls, fixture("google"));
      expect(before.summary).toMatchObject({
        calls: 5,
        events: 4,
        review: 3,
        counts: { matched: 2, missing: 1, duplicate: 1, shifted: 1 },
      });
      expect(before.reviewCsv).toContain('"3","2|3","duplicate"');
      expect(
        compareFiles(calls, fixture("google-reconciled")).summary,
      ).toMatchObject({ review: 0, counts: { matched: 5 } });
    },
  );
  it("accepts each provider by itself, a one-record array, CSV or mixed sources", () => {
    for (const calls of [
      json(retell),
      json(vapi),
      json([vapi]),
      json([retell]),
      csv(callCsv),
    ]) {
      for (const cal of [json(calendar), csv(calendarCsv)]) {
        const report = compareFiles(calls, cal);
        expect(report.summary.review).toBe(0);
        expect(report.reviewCsv.trim().split("\n")).toHaveLength(1);
      }
    }
  });
  it("keeps unknowns for review, even with a success flag", () => {
    const call = structuredClone(retell);
    call.call_analysis.custom_analysis_data.slotparity_outcome = "unknown";
    expect(review(call).summary.counts.uncertain).toBe(1);
  });
  it("preserves contradictory not_booked calls and never infers a booking from a transcript", () => {
    const call = structuredClone(retell);
    call.call_analysis.custom_analysis_data.slotparity_outcome = "not_booked";
    expect(review(call, calendarEmpty).summary.counts.uncertain).toBe(1);
    expect(
      review({ ...call, transcript: "You are booked." }).summary.counts
        .unexpected,
    ).toBe(1);
    expect(() =>
      review({
        ...call,
        call_analysis: { call_successful: true, custom_analysis_data: {} },
        transcript: "You are booked.",
      }),
    ).toThrow(/configure both/);
  });
  it("fails closed on duplicate or absent Vapi outputs", () => {
    const outputs = vapi.message.artifact.structuredOutputs;
    for (const structuredOutputs of [
      { ...outputs, extra: outputs.field1 },
      { field1: outputs.field1 },
      { ...outputs, field2: { name: "slotparity_promised_at" } },
    ]) {
      expect(() =>
        review({
          message: { ...vapi.message, artifact: { structuredOutputs } },
        }),
      ).toThrow();
    }
  });
  it("rejects partial, mixed, repeated and wrong-kind records", () => {
    for (const bad of [
      [],
      [retell, retell],
      [vapi, retell],
      { ...vapi, call_id: id },
      null,
      { ...retell, call_status: "ongoing" },
      { message: { ...vapi.message, type: "tool-calls" } },
      { message: { ...vapi.message, call: { id, status: "in-progress" } } },
      { message: { ...vapi.message, artifact: { structuredOutputs: [] } } },
      { message: { ...vapi.message, artifact: {} } },
      { ...retell, call_analysis: {} },
    ])
      expect(() => review(bad)).toThrow();
  });
  it("validates fields before CSV encoding", () => {
    for (const [outcome, time] of [
      ["booked", null],
      ["booked", ""],
      ["yes", at],
      ["booked", at + ",x"],
      ["booked", at + "\n"],
      ["booked", "2027-02-29T10:00:00Z"],
      ["unknown", false],
    ]) {
      const row = {
        ...retell,
        call_analysis: {
          custom_analysis_data: {
            slotparity_outcome: outcome,
            slotparity_promised_at: time,
          },
        },
      };
      expect(() => review(row)).toThrow();
    }
    expect(() => review({ ...retell, call_id: "bad,id" })).toThrow();
    expect(() => review({ ...retell, call_id: "bad\nid" })).toThrow();
  });
  it("rejects duplicate JSON keys, including equivalent escaped keys", () => {
    const raw = JSON.stringify(retell).replace(
      '"call_id"',
      '"call_\\u0069d":"other","call_id"',
    );
    expect(() =>
      compareFiles({ format: "json", text: raw }, json(calendar)),
    ).toThrow(/duplicate JSON/);
  });
  it("does not echo invalid data, timestamps, IDs or arbitrary provider fields", () => {
    const hidden = "PRIVATEINPUT";
    const calls = {
      ...retell,
      call_id: hidden,
      transcript: hidden,
      from_number: hidden,
    };
    const output = review(calls);
    expect(JSON.stringify(output)).not.toMatch(/PRIVATEINPUT|ref-A|ref-B|2027/);
    const malformed = [
      JSON.stringify(calls).slice(0, -1),
      JSON.stringify({ ...calls, call_id: "bad," + hidden }),
    ];
    for (const text of malformed) {
      const run = () => compareFiles({ format: "json", text }, json(calendar));
      expect(run).toThrow();
      expect(run).not.toThrow(/PRIVATEINPUT/);
    }
  });
});

describe("calendar exports", () => {
  it("follows the page chain even when a page is empty", () => {
    const chain = [
      {
        pageToken: null,
        response: { ...calendarEmpty, nextPageToken: "first-next" },
      },
      { pageToken: "first-next", response: calendar },
    ];
    expect(review(retell, chain).summary.counts.matched).toBe(1);
  });
  it("rejects truncation, reordered, cyclic, missing and extra pages", () => {
    const initial = { ...calendar, nextPageToken: "partial" };
    const first = { pageToken: null, response: initial };
    for (const bad of [
      initial,
      [first],
      [],
      [calendar],
      [first, { pageToken: "partial", response: initial }],
      [first, { pageToken: "wrong", response: calendarEmpty }],
      [{ pageToken: "partial", response: calendar }],
      [
        { pageToken: null, response: calendar },
        { pageToken: null, response: calendarEmpty },
      ],
      { ...calendar, nextPageToken: false },
      { items: [entry] },
      { kind: "calendar#events" },
    ]) {
      expect(() => review(retell, bad)).toThrow();
    }
  });
  it("refuses shared-only IDs, tombstones, all-day or recurring entries, missing timezone or status", () => {
    for (const bad of [
      { ...entry, extendedProperties: { shared: { call_id: id } } },
      { id: "e1", status: "cancelled" },
      { ...entry, start: { date: "2027-01-05" } },
      { ...entry, start: { dateTime: "2027-01-05T14:00:00", timeZone: "UTC" } },
      { ...entry, status: undefined },
      { ...entry, status: "active" },
      { ...entry, recurringEventId: "series" },
      { ...entry, recurrence: ["RRULE:FREQ=DAILY"] },
    ])
      expect(() => review(retell, { ...calendar, items: [bad] })).toThrow();
  });
  it("carries cancellation and tentative statuses and ignores unrelated fields", () => {
    expect(
      review(retell, {
        ...calendar,
        items: [{ ...entry, status: "cancelled" }],
      }).summary.counts.cancelled,
    ).toBe(1);
    expect(
      review(retell, {
        ...calendar,
        items: [{ ...entry, status: "tentative", location: "x" }],
      }).summary.counts.uncertain,
    ).toBe(1);
  });
  it("reports file positions after grouped join, including quoted CSV IDs and orphan records", () => {
    const calendarText =
      "\uFEFFcall_id,event_id,status,starts_at\r\n" +
      [
        'other,"E1",confirmed,' + at,
        'ref-A,"E2",confirmed,' + at,
        'other,"E3",confirmed,' + at,
        "ref-A,E4,confirmed," + at,
      ].join("\r\n") +
      "\r\n";
    const report = compareFiles(csv(callCsv), csv(calendarText));
    expect(report.reviewCsv).toContain('"1","2|4","duplicate"');
    expect(report.reviewCsv).toContain('"","1|3","orphan"');
  });
});
