# SlotParity offline integration guide

Compare what a phone agent promised with what reached the booking calendar. The command reads two local files and writes aggregate JSON or a review worksheet to standard output. There is no account, webhook, package installation, network request, live call or calendar update.

## Run the synthetic checks

Use Node.js 24.5 or later, from the extracted project directory. Keep the files under `src/` together. These commands work in Terminal, PowerShell and Windows Command Prompt.

```sh
node src/cli.ts integrations/vapi.json integrations/google.json
node src/cli.ts integrations/retell.json integrations/google.json --review
node src/cli.ts integrations/vapi.json integrations/google-reconciled.json
```

All examples use invented IDs, shortened provider payloads and synthetic calendar snapshots. The same calls are represented twice so you can test each input format. Run each command separately. The first two intentionally exit with code 1.

| Run                       | Expected output                                                                                                                            | Exit |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---: |
| Vapi, first snapshot      | Five calls, four events, two matches, one missing record, one duplicate group and one time shift                                           |    1 |
| Retell, first snapshot    | Three exception rows. Call 2 has no event. Calendar records 2 and 3 share call 3. Call 4 points to calendar record 4 with the wrong start. |    1 |
| Vapi, reconciled snapshot | Five matches, including one call that promised no appointment. Four events and no exceptions.                                              |    0 |

A clean sample proves that the supplied records agree under the rules in [engine.md](engine.md). It says nothing about a live deployment or the accuracy of the labels. Replacing the calendar file in this exercise simulates reconciliation. SlotParity cannot fix a booking.

## Prepare a comparable snapshot

1. Choose one tenant, booking flow and source calendar. Use one intended new appointment per call. Split multi-appointment calls into separately validated exports outside this workflow.
2. Scope the calls and events to the same group of requests, including bookings for future dates. A calendar date filter applies to event times, which can differ materially from call dates. Wait for writes and retries to settle.
3. Attach a stable, opaque call ID to the calendar event when your booking system creates it. Keep the same ID through retries. Give every event its own event ID. Confirm which calendar copy contains the private field.
4. Label the final promise to the caller independently of tool status and calendar results. A successful call can have no appointment. An unsuccessful write can occur after a promise. Check sample labels against authorized evidence before relying on them.
5. Produce two UTF-8 files. Each can be CSV or JSON independently. Original exports stay on your machine. Strip recordings, names, phone numbers, transcripts, links, notes and credentials before processing. Never use a contact name or phone number as a join key.
6. Reconcile only after checking export completeness. Keep an authorized record of the source window, extraction time, timezone, mapping version and file order with every run. Compare matched populations when reviewing a change.

CSV input uses the exact headers and values in [engine.md](engine.md). The processor accepts up to 25,000 calls and 25,000 events. The file limits are 5 MiB for CSV and 20 MiB for JSON. Normalized JSON must also fit the 5 MiB CSV limit. The limit covers each file separately. Supply at least one call. An empty calendar is valid.

## Map the call promise

The following two fields are **custom configuration** for your system. Providers do not populate them automatically. Both must be present. The same contract applies to each provider.

| Field                    | Type           | Meaning                                                                                                                                             |
| ------------------------ | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `slotparity_outcome`     | String         | `booked` for one firm appointment promise, `not_booked` for no promise, `unknown` when unclear                                                      |
| `slotparity_promised_at` | String or null | The agreed local date and time with a known UTC offset, such as `2027-01-05T09:00:00-05:00`. Use null or an empty string when no time was promised. |

A booked call requires a timestamp. An ambiguous time or missing timezone needs manual resolution. Use `unknown` with a blank time when the intended instant cannot be determined. Unsupported values, duplicate event IDs and duplicate call IDs stop the entire run. Export objects with unique field names. The JSON reader retains the last occurrence of a repeated object key. The reader does not interpret summaries, recordings, transcripts, success flags or tool responses.

### Vapi

Use one full [end-of-call report](https://docs.vapi.ai/server-url/end-of-call-report) envelope or an array of them. Preserve `message.type` as `end-of-call-report` and use `message.call.id` as the join key. If present, `message.call.status` must be `ended`.

Configure two [structured outputs](https://docs.vapi.ai/assistants/structured-outputs) named exactly as in the table. The reader looks up each entry by its `name` inside `message.artifact.structuredOutputs`, then reads its `result`. The output IDs are installation-specific. Duplicate names are rejected. Compare the shape with [vapi.json](integrations/vapi.json).

### Retell

Use one completed [Get Call](https://docs.retellai.com/api-references/get-call) object or an array of them, with `call_status` set to `ended`. The join key is `call_id`. Configure both custom post-call analysis fields in `call_analysis.custom_analysis_data`. Compare with [retell.json](integrations/retell.json). A list wrapper or mixed-provider file is unsupported.

## Map the calendar

Supply a [Google Calendar events.list response](https://developers.google.com/workspace/calendar/api/v3/reference/events/list) with `kind` equal to `calendar#events` and an `items` array. Use the calendar copy that holds the private call ID. The [event resource](https://developers.google.com/workspace/calendar/api/v3/reference/events) documents this distinction. Retain the following fields on every event.

| Field                                | Requirement                                         |
| ------------------------------------ | --------------------------------------------------- |
| `id`                                 | Unique opaque event ID                              |
| `extendedProperties.private.call_id` | Exact case-sensitive call ID used on the voice side |
| `status`                             | Explicit `confirmed`, `tentative` or `cancelled`    |
| `start.dateTime`                     | Date and time with an explicit UTC offset or Z      |

For example, the call below promised 9 am at UTC−05. The calendar recorded 14:00 UTC, which is the same instant.

```json
{
  "kind": "calendar#events",
  "items": [
    {
      "id": "e0001",
      "status": "confirmed",
      "start": { "dateTime": "2027-01-05T14:00:00Z" },
      "extendedProperties": { "private": { "call_id": "a001" } }
    }
  ]
}
```

Use a dedicated or carefully scoped event export. Missing private IDs, recurring events, all-day entries and incomplete cancellation records fail the import. Google can omit deleted events unless specifically requested. Even an included deletion may retain only its ID. Recover the private call association and original time from your approved booking log before preparing a validated CSV. A missing event alone cannot establish that the agent failed.

### Multiple result pages

Keep `nextPageToken` in the export even when selecting a subset of fields. A single response with a continuation token fails. For multiple pages, supply an array of request-token and response pairs in order. This wrapper is the local file format. Your exporter supplies `pageToken` from each request. The first value must be null. Empty intermediate pages are valid.

```json
[
  {
    "pageToken": null,
    "response": {
      "kind": "calendar#events",
      "items": [],
      "nextPageToken": "synthetic-page-b"
    }
  },
  {
    "pageToken": "synthetic-page-b",
    "response": { "kind": "calendar#events", "items": [] }
  }
]
```

The parser rejects mismatched, repeated and unfinished chains. It cannot detect a missing first page presented as the only response, a stripped token, an omitted call, an incorrect filter or a partial sync. Reconcile source counts before interpreting results.

## Run repeatedly

```sh
node src/cli.ts calls.csv calendar.csv
node src/cli.ts calls.json calendar.csv --review
```

Use the exit codes to route each run. Save the aggregate result under a fresh filename for each snapshot, for example `node src/cli.ts calls.json calendar.json > summary-001.json`. Keep output paths separate from input files because shell redirection overwrites existing files.

| Exit | Meaning                                        | Operational response                                                                                                |
| ---: | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
|    0 | All supplied records matched                   | Record the source window and counts. Check unexpected volume drops independently.                                   |
|    1 | At least one record needs review               | Save the same run with `--review`. Check export scope, retries, later edits and cancellations before taking action. |
|    2 | Invalid input, file error or incorrect command | Reject this run. Correct the source shape and rerun. No valid summary was produced.                                 |

The JSON summary counts one finding per distinct call ID, including unmatched calendar IDs. The review count can therefore exceed the number of calls. Treat it as a count of groups, never as a lost-booking rate.

The review CSV excludes raw IDs, timestamps and quoted customer content. `call_record` and `calendar_records` are one-based data positions in the original inputs, skipping CSV headers and flattening event pages in order. A vertical bar separates multiple positions. A blank field means the corresponding record was absent. Only exception rows appear. Positions are local to the exact snapshot and change if the file order changes. Keep the original data under your own access controls. Use the original opaque join keys locally for comparisons across snapshots.

Only pass authorized, local files. The CLI has no retention database or transmission step. Files, terminal output, shell history and saved worksheets are still subject to the controls on your device.
