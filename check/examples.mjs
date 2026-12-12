/** A zero-install, bilingual walk-through built from executable CSV pairs. */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { audit } from "../src/audit.ts";

const cases = [
  {
    key: "retry",
    frKey: "relance",
    day: 6,
    time: "14:00",
    actual: ["14:00", "14:00"],
    fixed: ["14:00"],
    expected: "duplicate",
    en: [
      "The oil change is confirmed for Wednesday at 14:00.",
      "The workshop calendar accepted a write. The agent got no reply and tried again.",
      "Two live visits share the same call and time. A successful response on the second attempt does not settle the first one.",
      "Keep the first receipt. Replay the timeout in staging and require one live event at 14:00 after the queue settles.",
    ],
    fr: [
      "La vidange est confirmée mercredi à 14 h.",
      "L’agenda a enregistré le rendez-vous. Sans réponse de sa part, l’agent a renouvelé la demande.",
      "Deux interventions actives portent le même identifiant d’appel et le même horaire. La seconde réponse ne dit rien du premier enregistrement.",
      "Conservez le premier identifiant de réservation. En test, reproduisez la perte de réponse et exigez une seule intervention à 14 h après synchronisation.",
    ],
  },
  {
    key: "change",
    frKey: "modification",
    day: 9,
    time: "11:00",
    actual: ["10:30", "11:00"],
    fixed: ["-10:30", "11:00"],
    expected: "duplicate",
    en: [
      "Actually, make that Saturday at 11:00 instead of 10:30.",
      "The caller changes the time before hanging up. The confirmation text says 11:00.",
      "The new time is right. The original slot is still occupied.",
      "In staging, retain the earlier record as cancelled and verify that the only active appointment is at 11:00.",
    ],
    fr: [
      "Finalement, samedi à 11 h au lieu de 10 h 30.",
      "Le client change d’avis pendant l’appel. Le SMS confirme 11 h.",
      "Le nouveau créneau est bon. Celui de 10 h 30 reste occupé.",
      "En test, conservez la trace de l’ancien rendez-vous annulé. Seul celui de 11 h doit rester actif.",
    ],
  },
  {
    key: "request",
    frKey: "devis",
    day: 8,
    time: null,
    actual: ["09:00"],
    fixed: [],
    expected: "unexpected",
    en: [
      "Please send me a quote. I’ll book the visit later.",
      "A quote request reaches the office and the scheduling system.",
      "A request for a price created a confirmed visit. The caller never accepted a slot.",
      "Keep the quote task in the office queue. Verify separately that the task exists and that the calendar has no active visit. SlotParity checks the calendar side.",
    ],
    fr: [
      "Je veux juste un devis. Je réserverai la visite plus tard.",
      "Une demande de prix arrive au bureau et dans le logiciel de planification.",
      "Un rendez-vous a été créé sans qu’un créneau soit accepté.",
      "Conservez la tâche de devis dans la file du bureau. Contrôlez séparément la présence de la tâche et l’absence de visite active. SlotParity vérifie la partie agenda.",
    ],
  },
  {
    key: "hold",
    frKey: "option",
    day: 5,
    time: "09:00",
    actual: ["?09:00"],
    fixed: ["09:00"],
    expected: "uncertain",
    en: [
      "Your 09:00 workshop slot is confirmed.",
      "The diary contains one entry and the time looks correct.",
      "The bay is only on hold. The export cannot substantiate the firm promise.",
      "Run the booking in staging through the hold expiry. Require a confirmed event at the promised time before telling the caller it is booked.",
    ],
    fr: [
      "Votre créneau de 9 h à l’atelier est confirmé.",
      "Une seule ligne apparaît à la bonne heure dans l’agenda.",
      "Le créneau reste en option. L’export ne permet pas de confirmer la réservation ferme.",
      "En test, attendez l’expiration de l’option. Exigez une réservation ferme au bon horaire avant de la confirmer à l’appelant.",
    ],
  },
  {
    key: "area",
    frKey: "zone",
    day: 7,
    time: null,
    actual: ["-13:00"],
    fixed: ["-13:00"],
    expected: "matched",
    en: [
      "That postcode is outside our service area. No visit has been booked.",
      "The caller corrected the postcode. A provisional visit still appears in the export.",
      "This snapshot matches. Only a cancelled entry remains. Counting every row as a live job would give a false alarm.",
      "After correcting an address in staging, verify zero active jobs. Check separately that no engineer was dispatched.",
    ],
    fr: [
      "Cette adresse est hors secteur. Aucune intervention n’a été réservée.",
      "Le client a rectifié le code postal. La première visite figure toujours dans l’export.",
      "Les données concordent. La seule ligne est annulée. Compter toutes les lignes donnerait une fausse alerte.",
      "Après la correction de l’adresse en test, exigez zéro intervention active. Vérifiez séparément qu’aucun technicien n’a été envoyé.",
    ],
  },
  {
    key: "handoff",
    frKey: "transfert",
    day: 5,
    time: null,
    actual: ["15:30"],
    fixed: ["-15:30"],
    expected: "unexpected",
    en: [
      "I’ll leave a message for the team. They’ll call you back to agree a time.",
      "No booking was agreed during the call. A colleague opens the callback request.",
      "A confirmed visit appears despite the message-only outcome. Check whether a later conversation authorised it.",
      "In a test with no follow-up call, confirm the callback request exists separately and the calendar has no active visit.",
    ],
    fr: [
      "Je transmets votre message. L’équipe vous rappellera pour fixer l’horaire.",
      "Aucun créneau n’a été accepté. Un collègue ouvre la demande de rappel.",
      "Un rendez-vous ferme apparaît malgré la simple prise de message. Vérifiez si un autre échange l’a autorisé.",
      "En test, sans appel de suivi, vérifiez séparément la présence de la demande de rappel et l’absence de rendez-vous actif.",
    ],
  },
  {
    key: "sync",
    frKey: "synchro",
    day: 7,
    time: "10:00",
    actual: [],
    fixed: ["10:00"],
    expected: "missing",
    en: [
      "Thursday at 10:00 is in the diary.",
      "The receptionist confirms a booking. The export from the new branch arrives empty.",
      "The appointment is absent from this export. The wrong diary or a delayed sync could produce the same result.",
      "Check the branch, join key and sync window before retrying. Re-export the same cohort and require one active event at 10:00.",
    ],
    fr: [
      "C’est bien enregistré pour jeudi à 10 h.",
      "L’agent confirme la visite. L’export de la nouvelle agence est vide.",
      "Le rendez-vous manque dans cet export. Un mauvais agenda ou une synchronisation tardive peut produire le même résultat.",
      "Vérifiez l’agence, l’identifiant commun et le délai de synchronisation avant toute relance. Réexportez les mêmes appels et exigez une seule visite à 10 h.",
    ],
  },
  {
    key: "time",
    frKey: "horaire",
    day: 6,
    time: "14:30",
    actual: ["15:30"],
    fixed: ["14:30"],
    expected: "shifted",
    en: [
      "The visit starts at 14:30 and lasts one hour.",
      "The CRM has one booking and the field calendar has one visit.",
      "The visit starts at the promised end time. Matching counts cannot catch the extra hour.",
      "Compare both start fields in UTC. In staging, require exactly one active event at 14:30 local time and check duration separately.",
    ],
    fr: [
      "La visite commence à 14 h 30 et dure une heure.",
      "Le CRM et le planning du technicien affichent chacun une réservation.",
      "La visite commence à l’heure de fin annoncée. Le nombre de rendez-vous ne révèle pas ce décalage.",
      "Comparez les deux heures de début en UTC. En test, exigez une seule visite active à 14 h 30 locales et contrôlez la durée séparément.",
    ],
  },
];
const language = {
  en: {
    title: "Would you confirm this booking?",
    subtitle:
      "Choose a test. Read the call and the calendar, then reveal the result. Every example is fictional. Times are local to London in January 2027.",
    verdict: "Reveal the result and the acceptance test",
    labels: {
      duplicate: "Two active events",
      matched: "Matches",
      unexpected: "Unexpected booking",
      missing: "Missing from export",
      shifted: "Wrong start time",
      uncertain: "Needs evidence",
    },
    states: {
      confirmed: "confirmed",
      cancelled: "cancelled",
      tentative: "on hold",
    },
    empty: "No linked event",
    row: "Calendar after sync",
    test: "Acceptance test",
    recheck: "Passing snapshot",
    jump: "Choose another case",
    offer: "Request one test in your field layout",
    scope:
      "An indicative €190 before applicable tax covers a fictional reproduction, the expected result and one acceptance test. Share the platform and field names only. Keep customer records and credentials out. Written agreement precedes invoicing by bank transfer.",
    subject: "SlotParity single-case review",
    intro: "I would like a quote for a fictional test using our field names.",
    product: "Get the offline checker",
    run: "Replay all eight checks",
    source:
      "The same call records produce seven flags in the first export and none in the second. One cancelled visit is a deliberate control. No calendar is changed.",
    links: ["Calls", "First export", "Passing export"],
    file: "en",
  },
  fr: {
    title: "Confirmeriez-vous ce rendez-vous ?",
    subtitle:
      "Choisissez un exemple. Lisez l’appel et l’agenda, puis affichez le résultat. Tous les cas sont fictifs. Horaires de Paris en janvier 2027.",
    verdict: "Voir le résultat et le test de validation",
    labels: {
      duplicate: "Deux réservations actives",
      matched: "Concordance",
      unexpected: "Réservation inattendue",
      missing: "Absent de l’export",
      shifted: "Horaire décalé",
      uncertain: "À vérifier",
    },
    states: {
      confirmed: "confirmé",
      cancelled: "annulé",
      tentative: "en option",
    },
    empty: "Aucun événement associé",
    row: "Agenda après synchronisation",
    test: "Test de validation",
    recheck: "Exemple conforme",
    jump: "Autres cas",
    offer: "Demander un test au format de vos champs",
    scope:
      "Le tarif indicatif de 190 € HT comprend une reproduction fictive, le résultat attendu et un test de validation. Indiquez uniquement la plateforme et les noms de champs. N’envoyez aucune donnée client ni aucun accès. Facturation après accord écrit et règlement par virement.",
    subject: "SlotParity étude d’un cas",
    intro: "Je souhaite un devis pour un test fictif au format de nos champs.",
    product: "Télécharger l’outil hors ligne",
    run: "Rejouer les huit tests",
    source:
      "Pour les mêmes appels, le premier export produit sept alertes et le second aucune. Un rendez-vous annulé sert de témoin. Aucun agenda n’est modifié.",
    links: ["Appels", "Premier export", "Export conforme"],
    file: "fr",
  },
};
const write = process.argv[2] === "--write";
const dir = "examples";
if (write) mkdirSync(dir, { recursive: true });
function emit(name, body) {
  if (write) writeFileSync(dir + "/" + name, body);
  else
    assert.equal(readFileSync(dir + "/" + name, "utf8"), body, "Stale " + name);
}
function format(rows) {
  return rows.map((fields) => fields.join(",") + "\n").join("");
}
for (const [locale, lang] of Object.entries(language)) {
  const isFr = locale === "fr";
  const label = (c) => (isFr ? c.frKey : c.key);
  const stamp = (day, time) =>
    "2027-01-0" + day + "T" + time + ":00" + (isFr ? "+01:00" : "Z");
  const calls = [["call_id", "outcome", "promised_at"]];
  const before = [["call_id", "event_id", "status", "starts_at"]];
  const after = [before[0]];
  const page = [
    "# " + lang.title,
    isFr
      ? "[English](en.md) · [SlotParity](../README.fr.md)"
      : "[Français](fr.md) · [SlotParity](../README.md)",
    lang.subtitle,
    cases
      .map(
        (c) =>
          "[" +
          label(c).at(0).toUpperCase() +
          label(c).slice(1) +
          "](#" +
          label(c) +
          ")",
      )
      .join("  ·  "),
    "**[" +
      lang.offer +
      "](mailto:adamzeraiki+slotparity@gmail.com?subject=" +
      encodeURIComponent(lang.subject) +
      ")** · " +
      lang.scope,
  ];
  const ids = new Set();
  for (const [i, c] of cases.entries()) {
    const k = label(c);
    assert.ok(/^[a-z]+$/.test(k) && !ids.has(k));
    ids.add(k);
    const ref = "QA0" + (i + 1);
    const call = [
      ref,
      c.time ? "booked" : "not_booked",
      c.time ? stamp(c.day, c.time) : "",
    ];
    calls.push(call);
    const conv = (records) =>
      records.map((item, j) => [
        ref,
        ref + "E" + (j + 1),
        item[0] === "-"
          ? "cancelled"
          : item[0] === "?"
            ? "tentative"
            : "confirmed",
        stamp(c.day, item.slice(-5)),
      ]);
    const old = conv(c.actual),
      next = conv(c.fixed);
    before.push(...old);
    after.push(...next);
    const visit = (rows) =>
      rows.length === 0
        ? lang.empty
        : rows
            .map(
              (r) =>
                "`" +
                r[1] +
                "` · " +
                r[3].slice(11, 16) +
                " " +
                lang.states[r[2]],
            )
            .join("  /  ");
    const test = (rows) =>
      audit(format([calls[0], call]), format([before[0], ...rows])).rows[0]
        .status;
    assert.equal(test(old), c.expected);
    assert.equal(test(next), "matched");
    const [promise, narrative, result, accept] = c[locale];
    const request =
      "mailto:adamzeraiki+slotparity@gmail.com?subject=" +
      encodeURIComponent(lang.subject + " " + ref) +
      "&body=" +
      encodeURIComponent(lang.intro + " " + ref + " / " + k);
    page.push(
      "## " + k.at(0).toUpperCase() + k.slice(1),
      "> " + (isFr ? "« " + promise + " »" : "“" + promise + "”"),
      narrative,
      "**" + lang.row + "**<br>" + visit(old),
      "<details>\n<summary>" + lang.verdict + "</summary>",
      "**" + lang.labels[c.expected] + "**<br>" + result,
      "**" + lang.test + "**<br>" + accept,
      "**" + lang.recheck + "**<br>" + visit(next),
      "[" +
        lang.offer +
        " · 190 €](" +
        request +
        ")  ·  [" +
        lang.jump +
        "](" +
        locale +
        ".md)",
      "</details>",
    );
  }
  const snapshots = [calls, before, after].map(format);
  const a = audit(snapshots[0], snapshots[1]),
    b = audit(snapshots[0], snapshots[2]);
  assert.equal(a.calls, 8);
  assert.equal(a.counts.matched, 1);
  assert.equal(b.counts.matched, 8);
  assert.deepEqual(
    a.rows.map((x) => x.status),
    cases.map((c) => c.expected),
  );
  const links = ["calls", "first", "passing"].map((x, i) => {
    const filename = locale + "-" + x + ".csv";
    emit(filename, snapshots[i]);
    return "[" + lang.links[i] + "](" + filename + ")";
  });
  page.push(
    "## " + lang.run,
    lang.source,
    links.join(" · "),
    "```sh\nnode src/cli.ts examples/" +
      locale +
      "-calls.csv examples/" +
      locale +
      "-first.csv --review\nnode src/cli.ts examples/" +
      locale +
      "-calls.csv examples/" +
      locale +
      "-passing.csv\n```",
    "[" +
      lang.product +
      "](https://github.com/Azzbee/slotparity/releases/download/v1.0.0/SlotParity.zip) · Adam Zeraiki EI · adamzeraiki+slotparity@gmail.com",
  );
  const markdown = page.join("\n\n") + "\n";
  assert.equal((markdown.match(/<details>/g) || []).length, 8);
  assert.equal((markdown.match(/<\/details>/g) || []).length, 8);
  emit(locale + ".md", markdown);
  console.log(
    locale,
    "8 scenarios and 8 passing controls verified, plus both batch outcomes.",
  );
}
