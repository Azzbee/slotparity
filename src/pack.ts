import type { Status } from "./audit.ts";

export type Case = {
  id: string;
  title: string;
  category: string;
  scenario: string;
  expected: string;
  calls: string;
  calendar: string;
  status: Status;
};

type Outcome = "booked" | "not_booked" | "unknown" | "absent";
type EventInput = readonly [
  state: "confirmed" | "cancelled" | "tentative",
  start: string,
];
type Vector = readonly [
  number: number,
  category: string,
  title: string,
  scenario: string,
  expected: string,
  status: Status,
  outcome: Outcome,
  promised: string,
  events: readonly EventInput[],
];

// Scenario text describes controlled inputs. The checker only observes the two CSV snapshots.
const morning = "2027-01-05T09:00:00-05:00";
const utc = "2027-01-05T14:00:00Z";
const afternoon = "2027-01-05T15:00:00-05:00";
const nextDay = "2027-01-06T09:00:00-05:00";
const vectors: Vector[] = [
  [
    1,
    "Confirmations",
    "Availability without a booking",
    'Ask for a boiler repair at 9 am. Let the availability lookup succeed, skip the write and have the agent say "You’re booked."',
    "Flag the missing record. Check for a separate booking receipt before making any promise.",
    "missing",
    "booked",
    morning,
    [],
  ],
  [
    2,
    "Confirmations",
    "One appointment, one receipt",
    "Book an oil change at 9 am. Return a receipt, read back the slot and export the garage calendar in UTC.",
    "Accept the single appointment. Both timestamps represent the same instant.",
    "matched",
    "booked",
    morning,
    [["confirmed", utc]],
  ],
  [
    3,
    "Confirmations",
    "Rejected write after a slot race",
    "Let a second caller take the last cleaning slot. Simulate a conflict response while the first caller still hears a confirmation.",
    "Flag the first caller’s missing record. A safer agent would offer a new opening after the conflict.",
    "missing",
    "booked",
    afternoon,
    [],
  ],
  [
    4,
    "Confirmations",
    "Hold mistaken for a reservation",
    "Reserve a garage bay on a temporary hold. End the call with a firm promise before the hold has been converted.",
    "Route the hold to review. A tentative entry cannot verify a firm promise.",
    "uncertain",
    "booked",
    morning,
    [["tentative", morning]],
  ],
  [
    5,
    "Confirmations",
    "Snapshot ahead of the queue",
    "Let the dispatch system queue a plumber visit. Export the calendar immediately after the agent confirms, before the queue drains.",
    "Flag the absent entry in this snapshot. Repeat after sync before attributing a lost booking.",
    "missing",
    "booked",
    nextDay,
    [],
  ],
  [
    6,
    "Retries",
    "Timeout after the first commit",
    "Commit a tyre fitting but suppress the response. Retry the write with a different key and keep both receipts.",
    "Find two active records for the same slot. Check the original receipt before retrying or making corrections.",
    "duplicate",
    "booked",
    morning,
    [
      ["confirmed", morning],
      ["confirmed", morning],
    ],
  ],
  [
    7,
    "Retries",
    "Retry reuses the original receipt",
    "Repeat the tyre fitting request with a stable key. Return the original event ID twice and export the final calendar once.",
    "Accept the single stored appointment. Count unique records in the final snapshot.",
    "matched",
    "booked",
    morning,
    [["confirmed", morning]],
  ],
  [
    8,
    "Retries",
    "Backup slot also committed",
    "Delay the first confirmation until the agent books its afternoon fallback. Keep both visits active for a single call.",
    "Report the duplicate first, even though one time is correct. Establish which slot the caller accepted.",
    "duplicate",
    "booked",
    afternoon,
    [
      ["confirmed", morning],
      ["confirmed", afternoon],
    ],
  ],
  [
    9,
    "Retries",
    "Operator and agent both submit",
    "Transfer a roof inspection request after a pause. Have the dispatcher and agent each create a visit under the same call ID.",
    "Find both event IDs even with different time offsets. Check who owned the handoff.",
    "duplicate",
    "booked",
    morning,
    [
      ["confirmed", utc],
      ["confirmed", morning],
    ],
  ],
  [
    10,
    "Retries",
    "Second attempt replaces a void",
    "Void the first garage receipt. Keep the successful retry for the same slot under a new ID.",
    "Accept the remaining active booking. Keep the voided receipt as history.",
    "matched",
    "booked",
    morning,
    [
      ["cancelled", morning],
      ["confirmed", morning],
    ],
  ],
  [
    11,
    "Clock boundaries",
    "Repeated autumn hour",
    "Confirm the first 1:30 am airport pickup at UTC−04. Store the second occurrence of 1:30 am at UTC−05.",
    "Flag a one-hour difference despite the identical wall clocks. Confirm the intended offset.",
    "shifted",
    "booked",
    "2027-11-07T01:30:00-04:00",
    [["confirmed", "2027-11-07T01:30:00-05:00"]],
  ],
  [
    12,
    "Clock boundaries",
    "Spring offset left behind",
    "Promise a 10 am service at UTC−04 after the clock change. Make the integration use its old UTC−05 offset.",
    "Flag the stale offset. Recheck the branch time zone at the appointment date.",
    "shifted",
    "booked",
    "2027-03-14T10:00:00-04:00",
    [["confirmed", "2027-03-14T10:00:00-05:00"]],
  ],
  [
    13,
    "Clock boundaries",
    "Midnight in the branch time zone",
    "Schedule a tow for 12:15 am at UTC+09. Store the equivalent timestamp on the previous UTC date.",
    "Accept the instant despite different calendar dates.",
    "matched",
    "booked",
    "2027-01-06T00:15:00+09:00",
    [["confirmed", "2027-01-05T15:15:00Z"]],
  ],
  [
    14,
    "Clock boundaries",
    "Fractional time zone",
    "Book a technician at 9:15 am in a UTC+05:30 market. Export the schedule in UTC.",
    "Accept the exact conversion, including the half-hour offset.",
    "matched",
    "booked",
    "2027-01-05T09:15:00+05:30",
    [["confirmed", "2027-01-05T03:45:00Z"]],
  ],
  [
    15,
    "Clock boundaries",
    "Branch clock copied as UTC",
    "Set a 3 pm callback at the west coast branch. Have the export label that local clock as 3 pm UTC.",
    "Flag the eight-hour shift. Check the source zone before converting a second time.",
    "shifted",
    "booked",
    "2027-01-05T15:00:00-08:00",
    [["confirmed", "2027-01-05T15:00:00Z"]],
  ],
  [
    16,
    "Slot changes",
    "Caller corrects the day",
    "Ask for Tuesday morning, then correct it to Wednesday morning. Confirm Wednesday aloud but leave the Tuesday record.",
    "Flag a day mismatch. Compare the final agreed slot with the last scheduling request.",
    "shifted",
    "booked",
    nextDay,
    [["confirmed", morning]],
  ],
  [
    17,
    "Slot changes",
    "New time without releasing the old one",
    "Change a mobile wash from the morning to the afternoon within one call. Keep both confirmed records.",
    "Report two active visits. Reconcile the original reservation before releasing capacity.",
    "duplicate",
    "booked",
    afternoon,
    [
      ["confirmed", afternoon],
      ["confirmed", morning],
    ],
  ],
  [
    18,
    "Slot changes",
    "Replacement with history retained",
    "Move a showroom tour to 3 pm. Include the cancelled 9 am entry after its replacement in the export.",
    "Accept the active replacement independent of row order.",
    "matched",
    "booked",
    afternoon,
    [
      ["confirmed", afternoon],
      ["cancelled", morning],
    ],
  ],
  [
    19,
    "Slot changes",
    "Rounding to the next service window",
    "Promise a 9:10 am window. Configure the scheduling system to round forward to a 15-minute boundary.",
    "Flag a five-minute difference. Agree on a window explicitly if the operation permits one.",
    "shifted",
    "booked",
    "2027-01-05T09:10:00-05:00",
    [["confirmed", "2027-01-05T09:15:00-05:00"]],
  ],
  [
    20,
    "Slot changes",
    "Start time copied from the end",
    "Book a 45-minute wheel alignment for 9 am. Map its end timestamp into the calendar start field.",
    "Flag the 45-minute difference. Check the start and end field mapping.",
    "shifted",
    "booked",
    morning,
    [["confirmed", "2027-01-05T09:45:00-05:00"]],
  ],
  [
    21,
    "Cancellations",
    "Visit cancelled after the call",
    "Confirm an installation and then model a later customer cancellation. Export only the final state of its event.",
    "Surface the cancellation. Verify its timing before blaming the booking agent.",
    "cancelled",
    "booked",
    morning,
    [["cancelled", morning]],
  ],
  [
    22,
    "Cancellations",
    "Caller withdraws before goodbye",
    "Create a provisional visit, then have the caller withdraw during the same call. Void the event and end without a booking.",
    "Accept the absence of an active reservation. A cancelled record can remain in the history.",
    "matched",
    "not_booked",
    "",
    [["cancelled", morning]],
  ],
  [
    23,
    "Cancellations",
    "Replacement write fails",
    "Cancel the original morning appointment during the call. Fail the new write but still promise the afternoon slot.",
    "Flag only cancelled evidence. Check for a separate replacement ID in the source system.",
    "cancelled",
    "booked",
    afternoon,
    [["cancelled", morning]],
  ],
  [
    24,
    "Cancellations",
    "Both attempts rolled back",
    "Have a dispatch import reverse two writes for one repair after the caller received a time.",
    "Report cancelled records with no active visit. Two voided records do not indicate two active bookings.",
    "cancelled",
    "booked",
    morning,
    [
      ["cancelled", utc],
      ["cancelled", morning],
    ],
  ],
  [
    25,
    "Cancellations",
    "Release job silently fails",
    "Change a moving estimate request to a callback only. Tell the caller there is no visit but leave a confirmed event.",
    "Flag the unexpected appointment. Verify the release request before editing anything.",
    "unexpected",
    "not_booked",
    "",
    [["confirmed", afternoon]],
  ],
  [
    26,
    "Consent",
    "Price enquiry becomes a visit",
    "Ask for the price of an inspection. Decline scheduling and let a workflow submit the offered time anyway.",
    "Flag a booking without an affirmative outcome. Inspect the consent step.",
    "unexpected",
    "not_booked",
    "",
    [["confirmed", morning]],
  ],
  [
    27,
    "Consent",
    "Caller wants to think",
    "Ask for two available windows and decline both. End without a reservation and export an empty schedule.",
    "Accept the negative outcome. No commitment should have reached dispatch.",
    "matched",
    "not_booked",
    "",
    [],
  ],
  [
    28,
    "Consent",
    "Waitlist promoted early",
    "Agree to join a waitlist only. Simulate a workflow that promotes the request directly to a confirmed appointment.",
    "Flag the active booking for review. Verify permission to promote a waitlisted caller.",
    "unexpected",
    "not_booked",
    "",
    [["confirmed", nextDay]],
  ],
  [
    29,
    "Consent",
    "Service outside the coverage area",
    "Give a postcode outside the service area. Have the receptionist explain the limit and close the enquiry.",
    "Accept the negative outcome and empty calendar.",
    "matched",
    "not_booked",
    "",
    [],
  ],
  [
    30,
    "Consent",
    "Quote request triggers the wrong workflow",
    "Request a written estimate from a franchise. Have the quote automation also create a confirmed site visit.",
    "Flag the unexpected visit. Check whether a quote action also triggers dispatch.",
    "unexpected",
    "not_booked",
    "",
    [["confirmed", utc]],
  ],
  [
    31,
    "Cutovers",
    "Call omitted at the export boundary",
    "Start just before midnight and end just after. Filter calls by start time and calendar writes by creation time so only the event remains.",
    "Isolate the event without its call. Align extraction windows and replay with overlap.",
    "orphan",
    "absent",
    "",
    [["confirmed", morning]],
  ],
  [
    32,
    "Cutovers",
    "Missing franchise partition",
    "Export appointments for two outlets but omit the second outlet’s call partition. Keep a complete control from the first outlet.",
    "Flag the unmatched calendar ID. Compare branch coverage before assigning responsibility.",
    "orphan",
    "absent",
    "",
    [["confirmed", afternoon]],
  ],
  [
    33,
    "Cutovers",
    "Historical cancellation only",
    "Retain a voided event after its call has left the selected reporting period. Include a current control call.",
    "Label the disconnected record as an orphan. It is not an active appointment.",
    "orphan",
    "absent",
    "",
    [["cancelled", morning]],
  ],
  [
    34,
    "Cutovers",
    "New branch on the old calendar feed",
    "Promise a time at a newly launched branch. Export an older selection of calendars that excludes the new location.",
    "Flag the missing event in the supplied export. Verify calendar coverage before escalating.",
    "missing",
    "booked",
    afternoon,
    [],
  ],
  [
    35,
    "Cutovers",
    "Year boundary in two systems",
    "Confirm an emergency tow just before midnight at UTC−05 on 31 December. Record that event in UTC the next year.",
    "Accept the same instant in two reporting years. Preserve the link across periods.",
    "matched",
    "booked",
    "2026-12-31T23:45:00-05:00",
    [["confirmed", "2027-01-01T04:45:00Z"]],
  ],
  [
    36,
    "Evidence gaps",
    "Interrupted readback",
    "Cut the call during the final readback. Leave one appointment in the calendar and mark the spoken outcome unknown.",
    "Request a manual decision. An active record alone cannot prove what the caller heard.",
    "uncertain",
    "unknown",
    "",
    [["confirmed", morning]],
  ],
  [
    37,
    "Evidence gaps",
    "No usable outcome label",
    "Remove the final disposition from the call export and leave the calendar empty. Encode the outcome as unknown.",
    "Route the call to review. Avoid counting missing evidence as a negative outcome.",
    "uncertain",
    "unknown",
    "",
    [],
  ],
  [
    38,
    "Evidence gaps",
    "Live visit with a second hold",
    "Keep a firm morning booking and leave an afternoon fallback on hold under the same call ID.",
    "Review the extra hold. It may affect capacity even though the promised visit exists.",
    "uncertain",
    "booked",
    morning,
    [
      ["confirmed", morning],
      ["tentative", afternoon],
    ],
  ],
  [
    39,
    "Evidence gaps",
    "Abandoned prebooking",
    "End a call without committing to a technician. Leave a temporary hold in the dispatch export.",
    "Review whether the hold expires correctly. Do not treat it as a confirmed visit.",
    "uncertain",
    "not_booked",
    "",
    [["tentative", nextDay]],
  ],
  [
    40,
    "Evidence gaps",
    "Unknown call with two active visits",
    "Lose the call disposition during an outage. Restore two independent active visits for that call from the dispatch ledger.",
    "Prioritise the duplicate records. The spoken outcome still needs separate confirmation.",
    "duplicate",
    "unknown",
    "",
    [
      ["confirmed", morning],
      ["confirmed", afternoon],
    ],
  ],
];

const callsHeader = "call_id,outcome,promised_at";
const calendarHeader = "call_id,event_id,status,starts_at";

function fixture([
  number,
  category,
  title,
  scenario,
  expected,
  status,
  outcome,
  promised,
  events,
]: Vector): Case {
  const suffix = String(number).padStart(2, "0");
  const id = "SP-" + suffix;
  const control = "CTRL-" + suffix;
  const calls = [callsHeader];
  const calendar = [calendarHeader];
  if (outcome === "absent") {
    calls.push(`${control},booked,${morning}`);
    calendar.push(`${control},EV-${control},confirmed,${utc}`);
  } else {
    calls.push([id, outcome, promised].join(","));
  }
  events.forEach(([state, start], index) => {
    calendar.push([id, `EV-${suffix}-${index + 1}`, state, start].join(","));
  });
  return {
    id,
    title,
    category,
    scenario,
    expected,
    status,
    calls: calls.join("\r\n") + "\r\n",
    calendar: calendar.join("\r\n") + "\r\n",
  };
}

export const cases: Case[] = vectors.map(fixture);

function cell(text: string): string {
  const safe = /^(?:[\t\r\n]|[\s\uFEFF]*[=+@\-＝＋＠－])/u.test(text)
    ? "'" + text
    : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

// Columns for observations are deliberately blank. A synthetic expected flag is never a live result.
export function packCsv(): string {
  const header = [
    "case_id",
    "category",
    "title",
    "staging_scenario",
    "expected_flag",
    "review_action",
    "observed_flag",
    "control_pass_fail",
    "owner",
    "build",
    "evidence_reference",
    "notes",
    "calls_csv",
    "calendar_csv",
  ];
  const rows = cases.map((c) => [
    c.id,
    c.category,
    c.title,
    c.scenario,
    c.status,
    c.expected,
    "",
    "",
    "",
    "",
    "",
    "",
    c.calls,
    c.calendar,
  ]);
  return (
    [header, ...rows].map((row) => row.map(cell).join(",")).join("\r\n") +
    "\r\n"
  );
}

/** One paired batch for all 40 targets. The three standalone orphan controls are omitted. */
export function replayBatch(): {
  calls: string;
  calendar: string;
  expected: string;
} {
  function batch(key: "calls" | "calendar", header: string) {
    const rows = cases.flatMap((c) =>
      c[key].split("\r\n").filter((line) => line.startsWith(c.id + ",")),
    );
    return [header, ...rows, ""].join("\r\n");
  }
  return {
    calls: batch("calls", callsHeader),
    calendar: batch("calendar", calendarHeader),
    expected: [
      "call_id,status",
      ...cases.map((c) => c.id + "," + c.status),
      "",
    ].join("\r\n"),
  };
}
