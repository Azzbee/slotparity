# The right time, the wrong workshop

[Français](network.fr.md) · [Download the offline branch checker (ZIP)](https://github.com/Azzbee/slotparity/raw/refs/heads/main/public/pack/SlotParity-Network.zip)

Three callers get the times they requested. One appointment lands at the wrong branch. Two others compete for the same bay for 15 minutes. A start-time check alone passes all three.

![The 09:00 appointment lands at site 2 instead of site 1. At site 1, two vehicles share one bay for 15 minutes.](examples/branches-en.svg)

**Try the correction.** Extract the ZIP, open **SlotParity-Network.html** and choose **Recheck corrected sample**. The first booking moves to the promised site. The third gets its own bay. None of the times change. Switch between English and French or load the two example JSON files. Everything runs locally.

[Ask Adam Zeraiki EI about one workflow](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20-%20workshop%20check) with just the scheduling platform, approximate volume and whether the two exports share a call ID. Keep customer data in your environment. A review of one workflow covers mapping, exceptions, tailored staging tests and one recheck. Indicative fee **€2,500** before any applicable tax. Scope, timing and price require written agreement before invoicing by bank transfer. [Other review options](README.md#independent-review-for-teams).

## Run the same check in a terminal

From the repository root, use Node.js 24.5 or later. These examples use fictional data. The command reads one local file and needs no package install, calendar connection or API key.

```sh
node src/network.ts integrations/network.json
```

[Inspect the first snapshot](integrations/network.json). The command returns exit code 1 to request a review. All times in this example are UTC.

| Call | Promised visit | Calendar record | Result |
| --- | --- | --- | --- |
| 1 | Site 1 at 09:00 | Event 1 at site 2, 09:00–09:30 | Wrong site |
| 2 | Site 1 at 10:00 | Event 2 in bay 1, 10:00–10:30 | Shares bay 1 with event 3 |
| 3 | Site 1 at 10:15 | Event 3 in bay 1, 10:15–10:45 | Shares bay 1 with event 2 |

```json
{
  "calls": 3,
  "events": 3,
  "matchedStarts": 3,
  "bookingIssues": [],
  "wrongSite": [{ "callRecord": 1, "eventRecord": 1 }],
  "overlapGroups": [[2, 3]],
  "requiresReview": true
}
```

Now run the [corrected snapshot](integrations/network-corrected.json). The promises stay fixed. Event 1 moves to site 1 and event 3 moves to bay 2.

```sh
node src/network.ts integrations/network-corrected.json
```

All three issue lists are now empty. Exit code 0 means the supplied snapshot passed. Exit code 2 means invalid input or usage. Invalid input produces no report.

## Prepare a snapshot

Use this check for one independently verified booking per call and one exclusive resource per visit. Run it locally after calendar writes have settled. Agree on a stable mapping for every branch and resource first. Keep customer names, phone numbers, staff names, addresses, real business identifiers, recordings and notes out of the file. Use opaque tokens. The checker validates their format but cannot detect personal data inside a valid token.

Prepare one UTF-8 JSON object with exactly two arrays. Each record requires all the fields below as strings. Unknown or repeated fields invalidate the snapshot.

| Array | Fields | Meaning |
| --- | --- | --- |
| `calls` | `callId`, `site`, `promisedAt` | One row per confirmed promise. Record the branch and final start time from evidence independent of the calendar. |
| `events` | `callId`, `eventId`, `site`, `resource`, `status`, `startsAt`, `endsAt` | One current row per event. Use its actual branch, occupied resource and full interval. Include cancellations and holds. |

- Keep each `callId` unique in `calls` and each `eventId` unique in `events`, across all sites. Use the same call key on all related events, including retries. The pair of `site` and `resource` identifies an exclusive calendar. Bay 1 at site 2 is independent of bay 1 at site 1.
- Start tokens with an ASCII letter. Use up to 48 characters including letters, digits, underscores and hyphens. Matching is case-sensitive.
- Set `status` to `confirmed`, `cancelled` or `tentative`. Include start and end times for every event. The end must be later in absolute time.
- Use `YYYY-MM-DDTHH:mm[:ss[.fraction]]` with `Z` or a known offset, for example `2027-01-05T10:00:00+01:00`. Use years 0001–9999, up to nine fractional digits and offsets through ±14:00. Supply the actual offset at each endpoint. The unknown offset `-00:00` is invalid.
- The limit is 10 MiB, 1–25,000 calls and 0–25,000 events. Splitting one resource across exports can hide collisions.

## Read the evidence

Numbers refer to **one-based positions in each array**. The report omits IDs, times, site names and resource values. Keep the report and row mapping private.

- `matchedStarts` counts calls that pass the [basic reconciliation rules](engine.md). This count can include wrong-site and overlapping appointments.
- `bookingIssues` records missing, cancelled, duplicate, shifted, orphan or uncertain bookings. A null call position means there is no corresponding call in this snapshot. Tentative holds need review. The basic rules return one status per call key.
- `wrongSite` identifies each confirmed event linked to a different promised branch. Check branch aliases, manual transfers and later customer changes.
- `overlapGroups` lists connected groups of confirmed events sharing one exclusive resource at one site. Back-to-back bookings are allowed. If A overlaps B and B overlaps C, the three appear together even when A ends before C starts. Confirmed orphan and duplicate events still occupy capacity. Cancelled and tentative events are excluded from this calculation.

A record can appear in more than one list. Adding the counts can overstate the number of affected visits. Check the original booking history and actual capacity before changing anything. The command cannot establish customer harm or lost revenue. It cannot see omitted bookings, shared resources that move between sites, travel time, setup buffers or capacity above one. For non-booking promises use the [standard checker](README.md).
