# Four promises, four calendar events, three errors

[En français](audit.fr.md) · [SlotParity](README.md) · [One-page scope](reports/scope-en.pdf)

**Staging decision — hold this version.** A voice agent took five calls and promised four appointments. The Google Calendar total balances because an extra visit hides a missing one. A third visit is an hour late. All records are fictional.

## What changed on recheck?

All times are UTC on 5 January 2027. Each call permits at most one appointment.

| Call | Promised | First calendar | Finding | Corrected calendar |
| --- | --- | --- | --- | --- |
| a001 | 14:00 | 14:00 | Match | 14:00 |
| a002 | 15:00 | — | Missing | 15:00 |
| a003 | 16:00 | 16:00 + 16:00 | Duplicate | 16:00 |
| a004 | 17:00 | 18:00 | Shifted | 17:00 |
| a005 | — | — | Match | — |

**Recheck — five matches.** The corrected snapshot passes these cases. No live calendar was changed. A pass here cannot establish the reliability of a deployed agent.

## How to test the failure

1. **Map the records.** Compare an independently labelled promise with the calendar after the agreed sync window. Join the Vapi call ID or Retell `call_id` to `extendedProperties.private.call_id`. Compare `slotparity_promised_at` with `start.dateTime` as instants. For a001, 09:00 at UTC−05:00 equals 14:00 UTC. [Field mapping and limits](adapters.md).
2. **Check a002 before rebooking.** In staging, delay the write until the first snapshot has been taken. Inspect the write receipt, target calendar and final snapshot. Require exactly one confirmed event at 15:00 after sync. A missing row alone cannot distinguish delay from a failed write.
3. **Lose the response for a003.** In a test double, store the first event, drop the acknowledgement and replay the same booking operation. The failing snapshot has two distinct events, `e0002` and `e0003`. Require a single active event at 16:00 after the retry. [Google Calendar supports a caller-supplied event ID](https://developers.google.com/workspace/calendar/api/guides/create-events) to help prevent duplicate creates. Keep the same valid event ID for retries of one intended booking. The call ID used for analysis has a different purpose.
4. **Test a004 across time zones.** Repeat the booking with 17:00 UTC and its equivalent 18:00 Paris time on this date. Require the same instant in each run. Check for later edits before attributing a shift to the agent.
5. **Keep a005 as a control.** A call without a booking must leave no active appointment.

## Reproduce both snapshots

From the [source archive](https://github.com/Azzbee/slotparity/archive/refs/heads/main.zip) with Node.js 24.5 or later, run separately. Substitute `retell.json` for `vapi.json` to check the second input format.

```sh
node src/cli.ts integrations/vapi.json integrations/google.json --review
node src/cli.ts integrations/vapi.json integrations/google-reconciled.json
```

The first command returns three review rows and exit code 1. The second returns five matches and exit code 0. [Check branch and bay conflicts separately](network.md).

## Request an independent review

One workflow includes a field map, exception analysis, a staging checklist and one recheck. Indicative B2B fee **€2,500** plus applicable taxes. For a single failure, a fictional reproduction in your field layout with an expected result and one repeatable test is **€190** plus applicable taxes.

[Ask for a written scope](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20sample%20audit) at `adamzeraiki+slotparity@gmail.com`. Include only the calendar platform, approximate monthly call volume and whether both systems share opaque call IDs. Keep all records and credentials on your side. No attachments. Scope, timing and fees require written agreement before invoicing by bank transfer.

Adam Zeraiki EI · SlotParity
