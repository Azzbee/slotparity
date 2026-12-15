# SlotParity · AI booking checks

[Guide en français](README.fr.md)

**Your receptionist said “Tuesday at 10”. What ended up in the calendar?**

Compare independently labelled call outcomes with the calendar after sync. Look for an empty diary, two visits from one retry, or a booking that slipped an hour. Runs on your machine, with no account, API key, audio or network request.

**[See a sample booking audit](audit.md)** · [Try eight booking checks here](examples/en.md) · [Tests en français](examples/fr.md)

In the fictional audit, four promised visits produce four confirmed events. The totals look right. One caller has no appointment, another has two and a third is booked an hour late.

**For teams deploying a voice agent** · An independent review of one workflow covers field mapping, exception analysis, a staging checklist and one recheck. Indicative fee **€2,500** plus applicable taxes. [Request a written scope](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20workflow%20audit&body=Calendar%20platform%3A%20%0D%0AApproximate%20monthly%20calls%3A%20%0D%0AShared%20opaque%20call%20IDs%20%28yes%2Fno%2Funsure%29%3A%20) or email `adamzeraiki+slotparity@gmail.com` with just your calendar platform, approximate monthly calls and whether both systems share an opaque call ID. No customer data or files. Scope, timing and fees require written agreement before invoicing by bank transfer.

### Run the free check locally

**[Download the offline checker (ZIP)](https://github.com/Azzbee/slotparity/raw/refs/heads/main/public/pack/SlotParity.zip)** · **[See a sample report (PDF)](reports/sample-en.pdf)**

Extract `SlotParity.zip` and open `SlotParity.html` in a modern browser. The folder includes sample exports, five PDF files and setup instructions in English and French. Choose **Try a sample**, then **Recheck with corrected sample**. Three exceptions disappear when you switch to the corrected records. **Run all 40** exercises the staging library. No installation needed.

[Download the 40-case test kit](https://github.com/Azzbee/slotparity/raw/refs/heads/main/public/pack/slotparity-40.zip) · [Read the CSV format](engine.md) · [Get the code](https://github.com/Azzbee/slotparity/archive/refs/heads/main.zip)

### Multiple branches or workshop bays?

[See why three correct times can still leave two issues](network.md) · [Download the bilingual branch checker (ZIP)](https://github.com/Azzbee/slotparity/raw/refs/heads/main/public/pack/SlotParity-Network.zip)

Compare the promised location with the actual workshop and find visits occupying the same exclusive bay. This separate offline app reads one JSON snapshot with branch codes, resource codes and end times. It includes a sample and a corrected export.

## Replay all 40 synthetic cases

Run `node check/replay.mjs` from the source folder with Node.js 24.5 or later. Each target is checked separately and then in a batch. All 40 expected outcomes include 10 matches and 30 deliberately seeded exceptions. [See the scoring rules and limitations](pack.md). The [custom license](LICENSE) for both the suite and the checker is identified here as `LicenseRef-SlotParity-Internal`.

## Run the five-call example from a terminal

Download and extract the code. With Node.js 24.5 or later, open the repository folder in a terminal and run each command separately. The checker has no runtime dependencies.

```sh
node src/cli.ts integrations/vapi.json integrations/google.json --review
node src/cli.ts integrations/vapi.json integrations/google-reconciled.json
```

The first command deliberately exits with code 1. It produces these three review items from synthetic exports.

| Call record | Calendar records | Finding | Check next |
| --- | --- | --- | --- |
| 2 | None | Missing | Check sync timing and the original write receipt. |
| 3 | 2 and 3 | Duplicate | Did a retry create a second active appointment? |
| 4 | 4 | Different time | Check the offset and any changes after the call. |

The second file resolves all three discrepancies. The same calls now produce five matches, including a correct non-booking. Exit code 0 means no exceptions. Code 2 means invalid input. The fixtures are synthetic and say nothing about production error rates.

## Test your workflow

Start with one new appointment per call and a stable link between both systems. Keep names, phone numbers, transcripts and customer details out of the exports. A call marked successful by a booking tool cannot serve as independent evidence of what the caller heard.

- **CSV** · Supply the [two exact headers](engine.md) and run `node src/cli.ts calls.csv calendar.csv --review`. Output uses record positions instead of customer identifiers.
- **JSON** · The [mapping guide](adapters.md) shows the required custom fields for exported Vapi or Retell records and Google Calendar. These are file readers. They do not connect to your accounts.
- **Staging** · [Run the 40 scenarios](pack.md) against an isolated test calendar. The pack includes paired inputs, expected flags and a worksheet. Test retries, tentative holds, reschedules and time zone changes without calling real customers.

A flag asks for investigation. Later edits, an incomplete export and a slow sync can look like failed bookings. SlotParity cannot establish lost revenue, verify identity, hear a call or change a calendar.

## Monthly reviews

[See a monthly change report (PDF)](reports/monthly.pdf) · [Set up a review](monthly.md)

Run `node src/monthly.ts integrations/monthly-demo.json > monthly-demo.html` to reproduce the synthetic report. It distinguishes new calls from retests and checks coverage against your declared source totals. A repeat check of the same five calls still counts as five calls.

## Independent review for teams

[See the one-page scope (PDF)](reports/scope-en.pdf) · [Périmètre en français (PDF)](reports/scope-fr.pdf)

For a fixed-scope B2B audit, [email Adam Zeraiki](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20audit). Include only the calendar platform, approximate call volume and whether both exports share a call ID. Keep customer data in your own environment.

For one specific failure, [request a single-case review](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20single-case%20review) at an indicative **€190**. Receive a reproduction using fictional records in your field layout, the expected result and one acceptance test. This covers one case. The team runs the test in staging.

The indicative audit fee is **€2,500** for one booking workflow, the field mapping, an exception review, a tailored staging checklist and one recheck. An optional **€2,000 monthly** review covers up to four review cycles on that workflow and a monthly change report. Taxes where applicable are separate. Scope, timing and fees require written agreement before invoicing by bank transfer. No automatic enrolment.

## Development

Use Node.js 24.5 or later and Bun 1.3.11. Run `bun install --frozen-lockfile`, then `bun run verify` for type checks, lint, unit tests, the offline build and DOM interaction tests. The build produces identical `SlotParity.html` and `dist/index.html` files. Run `python3 check/bundle.py` with Python 3.11+ to package the portable ZIP, or add `--check` to validate it without writing. For the branch checker, `bun run build-network.ts` rebuilds the HTML, `node check/branch-chart.mjs --write` refreshes the diagrams and `python3 check/pack-network.py` generates its ZIP. With Chrome installed, `node --test check/chrome.mjs check/network-chrome.mjs` exercises both apps at three viewport widths each. All fixtures are synthetic. Do not put customer data in issues, pull requests or commits. See the [usage terms](LICENSE).
