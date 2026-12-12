# Would you confirm this booking?

[Français](fr.md) · [SlotParity](../README.md)

Choose a test. Read the call and the calendar, then reveal the result. Every example is fictional. Times are local to London in January 2027.

[Retry](#retry)  ·  [Change](#change)  ·  [Request](#request)  ·  [Hold](#hold)  ·  [Area](#area)  ·  [Handoff](#handoff)  ·  [Sync](#sync)  ·  [Time](#time)

**[Request one test in your field layout](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20single-case%20review)** · An indicative €190 before applicable tax covers a fictional reproduction, the expected result and one acceptance test. Share the platform and field names only. Keep customer records and credentials out. Written agreement precedes invoicing by bank transfer.

## Retry

> “The oil change is confirmed for Wednesday at 14:00.”

The workshop calendar accepted a write. The agent got no reply and tried again.

**Calendar after sync**<br>`QA01E1` · 14:00 confirmed  /  `QA01E2` · 14:00 confirmed

<details>
<summary>Reveal the result and the acceptance test</summary>

**Two active events**<br>Two live visits share the same call and time. A successful response on the second attempt does not settle the first one.

**Acceptance test**<br>Keep the first receipt. Replay the timeout in staging and require one live event at 14:00 after the queue settles.

**Passing snapshot**<br>`QA01E1` · 14:00 confirmed

[Request one test in your field layout · 190 €](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20single-case%20review%20QA01&body=I%20would%20like%20a%20quote%20for%20a%20fictional%20test%20using%20our%20field%20names.%20QA01%20%2F%20retry)  ·  [Choose another case](en.md)

</details>

## Change

> “Actually, make that Saturday at 11:00 instead of 10:30.”

The caller changes the time before hanging up. The confirmation text says 11:00.

**Calendar after sync**<br>`QA02E1` · 10:30 confirmed  /  `QA02E2` · 11:00 confirmed

<details>
<summary>Reveal the result and the acceptance test</summary>

**Two active events**<br>The new time is right. The original slot is still occupied.

**Acceptance test**<br>In staging, retain the earlier record as cancelled and verify that the only active appointment is at 11:00.

**Passing snapshot**<br>`QA02E1` · 10:30 cancelled  /  `QA02E2` · 11:00 confirmed

[Request one test in your field layout · 190 €](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20single-case%20review%20QA02&body=I%20would%20like%20a%20quote%20for%20a%20fictional%20test%20using%20our%20field%20names.%20QA02%20%2F%20change)  ·  [Choose another case](en.md)

</details>

## Request

> “Please send me a quote. I’ll book the visit later.”

A quote request reaches the office and the scheduling system.

**Calendar after sync**<br>`QA03E1` · 09:00 confirmed

<details>
<summary>Reveal the result and the acceptance test</summary>

**Unexpected booking**<br>A request for a price created a confirmed visit. The caller never accepted a slot.

**Acceptance test**<br>Keep the quote task in the office queue. Verify separately that the task exists and that the calendar has no active visit. SlotParity checks the calendar side.

**Passing snapshot**<br>No linked event

[Request one test in your field layout · 190 €](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20single-case%20review%20QA03&body=I%20would%20like%20a%20quote%20for%20a%20fictional%20test%20using%20our%20field%20names.%20QA03%20%2F%20request)  ·  [Choose another case](en.md)

</details>

## Hold

> “Your 09:00 workshop slot is confirmed.”

The diary contains one entry and the time looks correct.

**Calendar after sync**<br>`QA04E1` · 09:00 on hold

<details>
<summary>Reveal the result and the acceptance test</summary>

**Needs evidence**<br>The bay is only on hold. The export cannot substantiate the firm promise.

**Acceptance test**<br>Run the booking in staging through the hold expiry. Require a confirmed event at the promised time before telling the caller it is booked.

**Passing snapshot**<br>`QA04E1` · 09:00 confirmed

[Request one test in your field layout · 190 €](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20single-case%20review%20QA04&body=I%20would%20like%20a%20quote%20for%20a%20fictional%20test%20using%20our%20field%20names.%20QA04%20%2F%20hold)  ·  [Choose another case](en.md)

</details>

## Area

> “That postcode is outside our service area. No visit has been booked.”

The caller corrected the postcode. A provisional visit still appears in the export.

**Calendar after sync**<br>`QA05E1` · 13:00 cancelled

<details>
<summary>Reveal the result and the acceptance test</summary>

**Matches**<br>This snapshot matches. Only a cancelled entry remains. Counting every row as a live job would give a false alarm.

**Acceptance test**<br>After correcting an address in staging, verify zero active jobs. Check separately that no engineer was dispatched.

**Passing snapshot**<br>`QA05E1` · 13:00 cancelled

[Request one test in your field layout · 190 €](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20single-case%20review%20QA05&body=I%20would%20like%20a%20quote%20for%20a%20fictional%20test%20using%20our%20field%20names.%20QA05%20%2F%20area)  ·  [Choose another case](en.md)

</details>

## Handoff

> “I’ll leave a message for the team. They’ll call you back to agree a time.”

No booking was agreed during the call. A colleague opens the callback request.

**Calendar after sync**<br>`QA06E1` · 15:30 confirmed

<details>
<summary>Reveal the result and the acceptance test</summary>

**Unexpected booking**<br>A confirmed visit appears despite the message-only outcome. Check whether a later conversation authorised it.

**Acceptance test**<br>In a test with no follow-up call, confirm the callback request exists separately and the calendar has no active visit.

**Passing snapshot**<br>`QA06E1` · 15:30 cancelled

[Request one test in your field layout · 190 €](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20single-case%20review%20QA06&body=I%20would%20like%20a%20quote%20for%20a%20fictional%20test%20using%20our%20field%20names.%20QA06%20%2F%20handoff)  ·  [Choose another case](en.md)

</details>

## Sync

> “Thursday at 10:00 is in the diary.”

The receptionist confirms a booking. The export from the new branch arrives empty.

**Calendar after sync**<br>No linked event

<details>
<summary>Reveal the result and the acceptance test</summary>

**Missing from export**<br>The appointment is absent from this export. The wrong diary or a delayed sync could produce the same result.

**Acceptance test**<br>Check the branch, join key and sync window before retrying. Re-export the same cohort and require one active event at 10:00.

**Passing snapshot**<br>`QA07E1` · 10:00 confirmed

[Request one test in your field layout · 190 €](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20single-case%20review%20QA07&body=I%20would%20like%20a%20quote%20for%20a%20fictional%20test%20using%20our%20field%20names.%20QA07%20%2F%20sync)  ·  [Choose another case](en.md)

</details>

## Time

> “The visit starts at 14:30 and lasts one hour.”

The CRM has one booking and the field calendar has one visit.

**Calendar after sync**<br>`QA08E1` · 15:30 confirmed

<details>
<summary>Reveal the result and the acceptance test</summary>

**Wrong start time**<br>The visit starts at the promised end time. Matching counts cannot catch the extra hour.

**Acceptance test**<br>Compare both start fields in UTC. In staging, require exactly one active event at 14:30 local time and check duration separately.

**Passing snapshot**<br>`QA08E1` · 14:30 confirmed

[Request one test in your field layout · 190 €](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20single-case%20review%20QA08&body=I%20would%20like%20a%20quote%20for%20a%20fictional%20test%20using%20our%20field%20names.%20QA08%20%2F%20time)  ·  [Choose another case](en.md)

</details>

## Replay all eight checks

The same call records produce seven flags in the first export and none in the second. One cancelled visit is a deliberate control. No calendar is changed.

[Calls](en-calls.csv) · [First export](en-first.csv) · [Passing export](en-passing.csv)

```sh
node src/cli.ts examples/en-calls.csv examples/en-first.csv --review
node src/cli.ts examples/en-calls.csv examples/en-passing.csv
```

[Get the offline checker](https://github.com/Azzbee/slotparity/releases/download/v1.0.0/SlotParity.zip) · Adam Zeraiki EI · adamzeraiki+slotparity@gmail.com
