# Monthly booking review

Produce a de-identified, print-ready HTML report for one booking workflow. The report keeps new periods separate from repeat checks. It shows where the supplied calendar agreed with the caller’s promised time, which calls need review and how much of each source was available.

## Reproduce the sample

Use Node.js 24.5 or later from the extracted project root. No package installation, credentials or network connection are required.

```sh
node src/monthly.ts integrations/monthly-demo.json > monthly-demo.html
```

Open `monthly-demo.html` locally. Print in A4 portrait or save as PDF. Disable browser headers and footers so the device path stays private. On Windows, use Command Prompt or PowerShell 7.4+ to preserve UTF-8 output. Choose a fresh output filename because the shell can overwrite an existing file before the program runs.

A successful report exits with **0**, even when records require review. Invalid input or incorrect usage exits with **2**, writes a short error to standard error and produces no report. If the shell has already created an empty output file, discard it. Use [the pair checker](adapters.md) to diagnose individual inputs. Its exit code 1 means exceptions were found.

The [synthetic example](integrations/monthly-demo.json) contains five calls and four promised appointments. On the first review one appointment matched its promised start. A correctly empty calendar for a non-booking brings the overall matches to two. Three calls need review. The later calendar has four matching appointments and all five calls match. The original five calls appear only once in the headline. This exercise changes a file, with no live calendar changes.

## Prepare a client review

1. Keep each client’s files in a private local workspace outside version control and public folders. Extract a clean copy of the runner there. Use independent files, never symbolic links or hard links.
2. Select one tenant, one workflow and a consistent scope. Prepare one to four dated reviews. Retain the source counts independently before converting, filtering or rejecting input. Capture the number of eligible calls and calendar events separately.
3. Prepare snapshots following the [CSV contract](engine.md) or [provider mappings](adapters.md). Use stable opaque pseudonyms for both call and event IDs across the entire month. Exclude personal data. Include the calendar records linked to the call cohort, even for later appointments. Wait for writes to settle.
4. Save the manifest beside the snapshots or in their parent directory. Use the same keys as the sample. Choose `operational` for approved real records only. Use `synthetic` for simulations. Keep any private notes and customer names outside the manifest.
5. Check every pair with `node src/cli.ts calls.csv calendar.csv --review`. Verify counts, periods and scope against the source before preparing the final report. Review late writes, later cancellations, retries and later edits separately.
6. Generate the HTML locally. Check the synthetic or operational label, source coverage and all exception groups. Share only the reviewed aggregate report through an approved channel. Keep inputs, record-position worksheets and ID mappings private.

## Manifest fields

| Top-level key | Value                                                                                          |
| ------------- | ---------------------------------------------------------------------------------------------- |
| `mode`        | `synthetic` or `operational`. The label is supplied by the operator.                           |
| `month`       | Reporting month in `YYYY-MM` format                                                            |
| `workflow`    | One of `new_appointment`, `workshop_booking`, `home_visit`, `site_survey` or `service_callout` |
| `cycles`      | An ordered array of one to four review objects, including retests                              |

| Review key                           | Value                                                                                                                                                                   |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reviewedOn`                         | Review date in `YYYY-MM-DD` format, within the report month and in chronological order                                                                                  |
| `start` and `end`                    | For a new period only. Inclusive call dates, ordered and non-overlapping, ending on or before the review date. The first period may start before the report month.      |
| `retestOf`                           | For a repeat check only. The one-based number of an earlier new period. Omit `start` and `end`. A second retest references the same original review.                    |
| `calls` and `calendar`               | Relative file paths inside the manifest folder or its subfolders. Each file may use CSV or JSON.                                                                        |
| `eligibleCalls` and `eligibleEvents` | Whole numbers from zero to one billion. Each must equal or exceed the corresponding supplied count. A retest keeps the original eligible call count. Events can change. |
| `change`                             | `baseline` for the first review. For later reviews choose the principal scope or release annotation below.                                                              |

Use `unchanged` for the same scope or `calendar_refreshed` for a fresh calendar snapshot. Other choices are `mapping_changed`, `release_changed`, `routing_changed`, `coverage_changed`, `locations_changed` and `labels_changed`. An annotation records a change in conditions. It cannot explain the difference in outcomes. Changed call labels require separate review because the exact original call snapshot must remain fixed for retests.

Use simple path components containing ASCII letters, digits, underscores, periods and hyphens, beginning with a letter, digit or underscore. Separate folders with `/`. The manifest path is relative to the working directory. Absolute paths, parent traversal, hidden path components, links, duplicate manifest fields and free-text annotations are rejected. The manifest limit is 16 KiB, the CSV limit is 5 MiB and the JSON limit is 20 MiB per file. The normalized limit for each export is 25,000 records and 5 MiB.

## Counting rules

- **First snapshots** add one row per supplied call across disjoint new periods. Reusing an opaque call or event ID in another period stops the report. The same check applies to the call IDs of unlinked calendar groups. Changing pseudonyms between periods can defeat this check. Input dates and eligible totals are declarations that require independent verification.
- **Booked matches** count only calls labelled `booked` with one confirmed event at the same instant and no unresolved hold. The denominator is all supplied calls labelled `booked`. N/A means none were labelled booked. A match says nothing about service attendance or customer identity.
- **All matches** include correct non-bookings. Every supplied call receives one finding. Calls without a match count as flagged. **Unlinked groups** are distinct calendar call IDs missing from the call export. Multiple calendar entries for the same absent call count as one group, separate from flagged calls.
- **Retests** require the same decoded call text, including record order, and the same eligible call count. Use the original file. Each recheck compares flagged call positions with the original snapshot, distinguishing previous flags now matching, continuing flags and newly flagged calls. Unlinked groups remain separate. A retest never adds its calls to the headline, even when it is repeated.
- **Coverage** always shows supplied records against independently declared eligible totals. An incomplete snapshot receives a warning. A full count alone cannot guarantee a complete or correctly linked export. Never extrapolate missing bookings, causality or revenue from these figures.

The standalone HTML includes aggregate counts, period dates and fixed workflow and change labels. It contains no customer identifiers, source paths, raw timestamps, JavaScript or external resources. Small cohorts and dates can still reveal operational information, so inspect the report before sharing.
