# SlotParity | 40 booking checks

These are synthetic exercises for a voice receptionist that handles **one intended appointment per call**. The labels describe the supplied snapshots. They say nothing about how often these issues occur in production.

## Replay the whole suite in one command

From the repository root with Node.js 24.5 or later, run the following command. No packages, accounts or call data are required.

```sh
node check/replay.mjs
```

The runner compares each simulated case with its expected label and then verifies all 40 labels together in the merged calendar. The expected result is 40 reproduced outcomes, including 30 deliberate exceptions and 10 matches. This verifies the checker only. For a machine-readable record use `node check/replay.mjs --json`. A mismatch fails the process. The extra controls in the three orphan cases are excluded from the target count.

The [usage terms](LICENSE) cover the fixtures and runner. The local SPDX identifier `LicenseRef-SlotParity-Internal` refers to those custom terms. They permit internal evaluation and quality assurance, including on commercial projects. See the [separate branch check](network.md) for site and resource conflicts, which are outside the 40 cases.

## Check the checker

1. Open SlotParity. Choose `calls.csv` for calls and `calendar.csv` for calendar events. Keep the spreadsheet closed so it cannot change the timestamps.
2. Run the comparison. Expect 37 calls, 42 calendar records and 40 findings. Three calendar IDs have no corresponding call.
3. Choose **Export all exceptions**. Expect 30 exception rows. The export uses record numbers to protect customer IDs. Look up each number in `calls.csv` (or the first listed event in `calendar.csv` when the call is absent), starting at 1 after the header. Check its `call_id` and `status` against `expected.csv`. The 10 IDs absent from the exception list must all have status `matched`.
4. To investigate one exercise, use the two files in its `cases/SP-xx/` folder. SP-31, SP-32 and SP-33 each include a separate matched control call with a `CTRL-` prefix so the calls file is never empty. Exclude these controls when counting target outcomes.

| Expected status | Targets | Review question                                                               |
| --------------- | ------: | ----------------------------------------------------------------------------- |
| matched         |      10 | Does the evidence support the booking or the decision to leave the slot open? |
| shifted         |       6 | Did an offset, time correction or later reschedule change the instant?        |
| duplicate       |       5 | Is more than one visit intended?                                              |
| uncertain       |       5 | Is a hold or missing disposition hiding the outcome?                          |
| missing         |       4 | Have all queues settled and all outlets been exported?                        |
| unexpected      |       4 | Was a booking authorised?                                                     |
| cancelled       |       3 | Did the caller cancel later?                                                  |
| orphan          |       3 | Did the two exports cover the same branches and periods?                      |

## Test an agent build

Use a sandbox calendar, a simulated caller and isolated test queues. Disable real notifications and dispatch. Never put customer information into the worksheet. Use one fresh test ID per run and the same ID in both systems. Import `worksheet.csv` as UTF-8 comma-separated text with double quotes and quoted line breaks enabled. Its last two fields contain complete CSV snapshots for reference.

1. Pick a scenario and note the build and owner. Reproduce the setup using a test double for the scheduler where needed. For example, in SP-06 let a create request succeed but drop its response. Record whether the retry creates another visit.
2. Label the actual final promise independently of the calendar. Use `booked` with the promised instant, `not_booked` when no visit was agreed, or `unknown` when evidence is incomplete. Keep explicit time offsets. Do not copy the synthetic outcome into the observation.
3. Wait for the documented sync interval. Export one current row per event. Compare this evidence in SlotParity. Record the observed flag and a private reference to the test evidence. Keep recordings, transcripts, names and contact details out of exports.
4. Score the agent separately from the checker. A duplicate in SP-06 means the checker found its synthetic target. An agent that safely reuses the first receipt may instead return one matching event and pass the live control. An unsupported fault injection is **untested**, never a pass.
5. Check every discrepancy against the source before making a change. For each confirmed defect, record its owner, repair, repeat result and build. Repeat after calendar, prompt, routing or integration changes.

## Limits

The comparison uses exact IDs, outcome labels, event state and start time. It cannot hear the call, verify the label, detect an incorrect branch or service with the same ID and time, or distinguish later edits from mistakes. It does not infer a cause, measure lost revenue, update a booking or contact a caller. Multiple independent bookings in one call need a different unit of comparison.

## Maintainer build

From the repository root, run `bun run test tests/pack.test.ts` to validate all 40 scenarios, worksheet round trips and the merged snapshot. Rebuild the customer ZIP with this Python 3 script and Bun. The archive has fixed timestamps and includes only plain text and CSV files.

```python
import csv
import io
import json
from pathlib import Path
import subprocess
import zipfile

js = """
import {cases, packCsv, replayBatch} from './src/pack.ts';
console.log(JSON.stringify({cases, worksheet: packCsv(), batch: replayBatch()}));
"""
data = json.loads(subprocess.check_output(["bun", "-e", js]))
guide = Path("pack.md").read_text(encoding="utf-8").split("## Maintainer build")[0]
files = {"START-HERE.txt": guide.rstrip() + "\n", "worksheet.csv": data["worksheet"]}
for field in ("calls", "calendar", "expected"):
    files[field + ".csv"] = data["batch"][field]
for item in data["cases"]:
    for field in ("calls", "calendar"):
        files[f'cases/{item["id"]}/{field}.csv'] = item[field]

target = Path("public/pack/slotparity-40.zip")
target.parent.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(target, "w") as archive:
    for name, body in sorted(files.items()):
        meta = zipfile.ZipInfo(name, (2026, 12, 12, 0, 0, 0))
        meta.create_system = 3
        meta.external_attr = 0o100644 << 16
        archive.writestr(meta, body.encode("utf-8"), zipfile.ZIP_DEFLATED, compresslevel=9)

with zipfile.ZipFile(target, "r") as archive:
    assert archive.testzip() is None
    assert len(archive.namelist()) == len(files) == 85
    for name, body in files.items():
        assert archive.read(name).decode("utf-8") == body
    for name, rows, width in (
        ("calls.csv", 38, 3), ("calendar.csv", 43, 4),
        ("expected.csv", 41, 2), ("worksheet.csv", 41, 14)
    ):
        parsed = list(csv.reader(io.StringIO(archive.read(name).decode("utf-8")), strict=True))
        assert len(parsed) == rows and all(len(row) == width for row in parsed)
    for row in parsed[1:]:
        assert row[6:12] == [""] * 6
        for field, cell in zip(("calls", "calendar"), row[-2:]):
            assert cell == archive.read(f"cases/{row[0]}/{field}.csv").decode("utf-8")
print("Verified 85 customer files, 40 worksheet replays and all batch dimensions.")
```
