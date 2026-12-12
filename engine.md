# Checking appointment records with SlotParity

Use the checker when each call is meant to create at most one new appointment and you can link the call and the calendar event using an exact key. It compares two snapshots. It cannot infer what a caller heard, what caused a discrepancy or whether a booking was later corrected.

## Prepare the exports

1. Select calls from a single workflow. Include failed calls as well as successful ones. Wait until the expected calendar sync delay has passed. Select the corresponding events by call ID, including appointments scheduled for future dates. Filtering events by their start time can wrongly exclude those bookings.
2. Replace IDs with stable pseudonyms in both files. Use the same token for the same call on both sides. Keep the lookup table outside the checker. Exclude names, phone numbers, emails, recordings, transcripts, API keys and notes. If IDs are unique only per location, prefix each ID with a location token. Prefer tokens like `c_001` to numeric IDs that spreadsheets can misread.
3. Use a single current snapshot of each event. Deduplicate changes upstream using the source system’s version history. Keep separately created events distinct, including cancellations. Missing keys cannot be matched reliably by time alone. Review those records separately and record their count.
4. Save both files as UTF-8 comma-separated CSV. Keep exact lowercase headers in the order shown. Use LF or CRLF line breaks. Quoted cells and a leading UTF-8 BOM are accepted. Omit blank lines, extra columns and padding spaces.

### Calls

```csv
call_id,outcome,promised_at
c_001,booked,2026-12-15T10:00:00+01:00
c_002,booked,2026-12-15T13:00:00Z
c_003,not_booked,
c_004,unknown,
```

Provide one row per call. Use `booked` for a confirmed promise and include the final agreed start time. Use `not_booked` for an explicit non-booking and leave the time blank. Use `unknown` when you cannot determine the promise. A proposed time without confirmation is insufficient evidence for `booked`. Keep the call classification independent of the calendar.

### Calendar

```csv
call_id,event_id,status,starts_at
c_001,e_01,confirmed,2026-12-15T09:00:00Z
c_003,e_02,cancelled,2026-12-16T13:00:00Z
```

Use one row per globally unique event ID with status `confirmed`, `cancelled` or `tentative`. Include the start time on every row, including cancellations. For an empty calendar, provide the header alone. Calls require at least one record.

Each file can contain up to 25,000 data rows and 5 MiB. IDs are case sensitive. Use 1–128 ASCII letters, digits, periods, underscores, colons or hyphens, beginning with a letter or digit. Times use `YYYY-MM-DDTHH:mm[:ss[.fraction]]` followed by `Z` or a known offset such as `+05:30`. Use years 0001–9999, hours 00–23, seconds 00–59, up to 9 fractional digits and offsets through ±14:00. Supply the actual offset at the appointment time, including daylight saving changes. The unknown offset `-00:00` is rejected. An invalid input stops the entire comparison.

## Interpret the results

Each distinct call ID gets one status. The first matching rule wins.

| Condition, in order                                   | Status       | What to verify                                                |
| ----------------------------------------------------- | ------------ | ------------------------------------------------------------- |
| Calendar ID group without a corresponding call        | `orphan`     | Export scope, group size and join keys                        |
| More than one confirmed event                         | `duplicate`  | Separate writes, retries or an intentional second appointment |
| Unknown call outcome                                  | `uncertain`  | Independent evidence of what the agent promised               |
| A non-booking with a confirmed event                  | `unexpected` | Delayed write or subsequent manual booking                    |
| Any tentative event remains                           | `uncertain`  | Outstanding calendar holds                                    |
| Non-booking with a promised time                      | `uncertain`  | Contradictory call label                                      |
| Other non-booking                                     | `matched`    | No active event is expected                                   |
| Booked call without linked events                     | `missing`    | Sync delay, export selection, join key and booking response   |
| Booked call with only cancelled events                | `cancelled`  | Later cancellation or rescheduling                            |
| Single confirmed event with a different start instant | `shifted`    | Offset, time correction or rescheduling                       |
| Single confirmed event at the promised instant        | `matched`    | Only the start time and key were reconciled                   |

Confirmed events are compared at exact UTC instants, preserving up to nanoseconds. A cancelled event and its confirmed replacement count as one active booking. The sample above yields two matches, one missing record and one uncertain record. A matched non-booking is a correct negative. **Do not divide all matches by calls to estimate booking success.** For the proportion of promised bookings with matching records, divide matches among calls labelled `booked` by all calls labelled `booked`. If none are labelled `booked`, that rate is undefined.

Treat every discrepancy as a review item. Check the original systems before contacting a caller or making calendar changes. The engine cannot validate identity, service, location, duration, attendance, revenue, chronology or consent.

## Reproduce the comparison

The synchronous function `audit(callsCsv, calendarCsv)` in [src/audit.ts](src/audit.ts) performs no network, storage or calendar operations. It indexes both inputs once and processes each group in linear time. Each returned row preserves the source timestamps and aligned event IDs in input order. Call rows appear first, followed by unmatched calendar groups in first-seen order. The number of rows equals the number of input calls plus the number of distinct orphan groups. The event count includes cancellations and tentative records.

`toCsv(result)` exports the review list. In each row, the first entry in `event_ids` corresponds to the first in `starts_at`, and so on. The separator within both fields is `|`. Retain the source calendar separately to check each event’s status. Import ID and timestamp columns as text. For very large event groups, use a CSV reader without spreadsheet cell length limits. Treat the export as sensitive and remove it when review is complete.

Run the engine tests from the project directory with `bun run test tests/audit.test.ts`. They cover status precedence, exact offset comparisons, malformed files, duplicate identifiers, byte and row limits, CSV quoting and formula safety.
