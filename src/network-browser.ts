import { LIMIT, networkAudit } from "./network-core.ts";
import original from "../integrations/network.json";
import corrected from "../integrations/network-corrected.json";

const el = (id: string) => document.getElementById(id)!;
const set = (id: string, value: string) => {
  el(id).textContent = value;
};
type Report = ReturnType<typeof networkAudit>;
type State =
  | { kind: "empty" | "loading" | "error" }
  | { kind: "original" | "corrected" | "imported"; result: Report };
let state: State = { kind: "empty" };
let language: "en" | "fr" = "en";
let revision = 0;
const t = (en: string, fr: string) => (language === "fr" ? fr : en);
const labels = Array.from(
  document.querySelectorAll<HTMLElement>("[data-fr]"),
  (n) => ({ n, en: n.textContent!, fr: n.dataset.fr! }),
);
const file = el("snapshot") as HTMLInputElement;

function renderRecords(r: Report) {
  const statuses = {
    missing: t("Missing", "Absent"),
    shifted: t("Changed time", "Horaire différent"),
    duplicate: t("Duplicate", "Doublon"),
    cancelled: t("Cancelled", "Annulé"),
    orphan: t("No matching call", "Sans appel associé"),
    uncertain: t("Unresolved", "À confirmer"),
    unexpected: t("Unexpected booking", "Réservation inattendue"),
  };
  const records = el("rows");
  const emit = (label: string, detail: string) => {
    const li = document.createElement("li"),
      strong = document.createElement("b");
    strong.textContent = label;
    li.append(strong, detail);
    records.append(li);
  };
  const list = (a: number[]) =>
    a.slice(0, 12).join(", ") + (a.length > 12 ? " …" : "");
  const call = t("Call", "Appel"),
    event = t("Event", "Entrée"),
    events = t("Events", "Entrées");
  const total =
    r.bookingIssues.length + r.wrongSite.length + r.overlapGroups.length;
  for (const issue of r.bookingIssues.slice(0, 25)) {
    emit(
      statuses[issue.status],
      [
        issue.callRecord ? call + " " + issue.callRecord : "",
        issue.eventRecords.length
          ? events + " " + list(issue.eventRecords)
          : "",
      ]
        .filter(Boolean)
        .join(" · "),
    );
  }
  for (const issue of r.wrongSite.slice(0, 25 - records.childElementCount)) {
    emit(
      t("Wrong site", "Mauvais site"),
      call + " " + issue.callRecord + " · " + event + " " + issue.eventRecord,
    );
  }
  for (const group of r.overlapGroups.slice(
    0,
    25 - records.childElementCount,
  )) {
    emit(t("Overlap", "Conflit"), events + " " + list(group));
  }
  set(
    "remaining",
    total === 0
      ? t(
          "No exceptions in the supplied records.",
          "Aucune anomalie dans les données fournies.",
        )
      : t(
          "Showing " +
            records.childElementCount +
            " of " +
            total +
            ". Save the JSON for the complete list of record numbers.",
          "Résultats affichés : " +
            records.childElementCount +
            " sur " +
            total +
            ". Le fichier JSON contient tous les numéros de ligne.",
        ),
  );
}

function render() {
  el("report").hidden = true;
  el("rows").replaceChildren();
  el("demo").hidden = el("imported").hidden = true;
  el("notice").classList.toggle("error", state.kind === "error");
  el("clear").hidden = state.kind === "empty";
  if (!("result" in state)) {
    set(
      "notice",
      state.kind === "error"
        ? t(
            "Snapshot rejected. Check UTF-8, the exact sample fields, unique IDs and valid dates. Use one JSON file up to 10 MiB.",
            "Fichier rejeté. Vérifiez le codage UTF-8, les champs de l’exemple, les identifiants uniques et les dates. Choisissez un seul fichier JSON de 10 Mio maximum.",
          )
        : state.kind === "loading"
          ? t("Reading locally…", "Lecture locale…")
          : t(
              "Open a JSON file or try the fictional example.",
              "Ouvrez un fichier JSON ou testez l’exemple fictif.",
            ),
    );
    return;
  }
  set("notice", "");
  const r = state.result,
    fixed = state.kind === "corrected",
    own = state.kind === "imported";
  el("report").classList.toggle("clean", !r.requiresReview);
  el("report").classList.toggle("real", own);
  set(
    "origin",
    own
      ? t("Imported snapshot", "Données importées")
      : fixed
        ? t("Corrected sample", "Exemple corrigé")
        : t("Synthetic sample", "Exemple fictif"),
  );
  set(
    "verdict",
    r.requiresReview
      ? t("Review required", "À vérifier")
      : t("No flags", "Aucune alerte"),
  );
  set(
    "size",
    t("Calls · ", "Appels · ") +
      r.calls +
      t("   /   Events · ", "   /   Entrées · ") +
      r.events,
  );
  set("matched", r.matchedStarts + " / " + r.calls);
  function metric(id: string, n: number) {
    set(id, String(n));
    el(id).classList.toggle("alert", n > 0);
  }
  metric("wrong", r.wrongSite.length);
  metric("basic", r.bookingIssues.length);
  metric("overlap", r.overlapGroups.length);
  if (own) {
    el("imported").hidden = false;
    renderRecords(r);
  } else {
    el("demo").hidden = false;
    el("fix").hidden = fixed;
    el("reset").hidden = !fixed;
    const bay = t(" · Bay ", " · Poste ");
    set("site1", (fixed ? "Site 1" : "Site 2") + bay + "1");
    set("site3", "Site 1" + bay + (fixed ? "2" : "1"));
    set(
      "chart-key",
      fixed
        ? t("Separate bays", "Postes distincts")
        : t("15 min overlap", "15 min de conflit"),
    );
    set(
      "story",
      fixed
        ? t("What changed", "Ce qui a changé")
        : t("Two checks need attention", "Deux points à vérifier"),
    );
    set(
      "note1",
      fixed
        ? t(
            "Visit 1 is back at Site 1. Its 09:00 start stayed the same.",
            "La visite 1 est revenue au site 1. L’horaire de 09:00 est inchangé.",
          )
        : t(
            "The caller chose Site 1. Visit 1 is on the calendar at Site 2, at the agreed time.",
            "Le client a choisi le site 1. La visite 1 figure au bon horaire sur le planning du site 2.",
          ),
    );
    set(
      "note2",
      fixed
        ? t(
            "Visit 3 moved to bay 2. Both visits can now start as promised.",
            "La visite 3 passe au poste 2. Les deux visites peuvent commencer à l’heure prévue.",
          )
        : t(
            "Visits 2 and 3 both need bay 1 at Site 1 from 10:15 to 10:30.",
            "Les visites 2 et 3 mobilisent toutes les deux le poste 1 du site 1 de 10:15 à 10:30.",
          ),
    );
  }
  el("report").hidden = false;
}

function display(next: State) {
  revision++;
  file.value = "";
  state = next;
  render();
}

function demo(fixed: boolean) {
  display({
    kind: fixed ? "corrected" : "original",
    result: networkAudit(JSON.stringify(fixed ? corrected : original)),
  });
}

async function load() {
  const f = file.files?.[0];
  if (!f) return;
  display({ kind: "loading" });
  const request = revision;
  try {
    if (!f.name.toLowerCase().endsWith(".json") || !f.size || f.size > LIMIT)
      throw new Error();
    const data = await f.arrayBuffer();
    if (request !== revision) return;
    const text = new TextDecoder("utf-8", { fatal: true }).decode(data);
    display({ kind: "imported", result: networkAudit(text) });
  } catch {
    if (request === revision) display({ kind: "error" });
  }
}

function download(name: string, data: unknown) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2) + "\n"], {
      type: "application/json",
    }),
  );
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

for (const locale of ["en", "fr"] as const) {
  el(locale).onclick = () => {
    language = locale;
    document.documentElement.lang = language;
    document.title = "SlotParity · Network";
    for (const entry of labels) entry.n.textContent = entry[language];
    for (const id of ["en", "fr"])
      el(id).setAttribute("aria-pressed", String(language === id));
    render();
  };
}
el("open").onclick = () => file.click();
file.onchange = () => void load();
el("sample").onclick = el("reset").onclick = () => demo(false);
el("fix").onclick = () => demo(true);
el("clear").onclick = () => display({ kind: "empty" });
el("save").onclick = () => {
  if ("result" in state)
    download("slotparity-" + state.kind + ".json", {
      source:
        state.kind === "imported" ? "imported" : "synthetic-" + state.kind,
      ...state.result,
    });
};
el("download").onclick = () => download("slotparity-sample.json", original);
demo(false);
