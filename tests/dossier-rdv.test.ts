import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { dossierRdv, texteDossier } from "../lib/dossier-rdv";
import { MARQUE_PREMIER } from "../lib/autopilote-inscrit";
import { prospectDefaults } from "../lib/seed";
import type { Meeting, Prospect } from "../lib/types";

/**
 * Le dossier du rendez-vous : ce que l'humain lit avant de décrocher. Ce qui
 * peut mentir, et que ce test refuse : une conversation perdue en route, une
 * question écrite du prospect qui n'arrive pas à l'appel, un fait deviné.
 */
const fiche = (o: Partial<Prospect> = {}): Prospect =>
  ({
    ...prospectDefaults,
    id: "p1",
    company: "PROMOTEUR EXEMPLE (DÉMO)",
    name: "",
    email: "contact@promoteur.example",
    city: "Lyon",
    stage: "contact",
    siren: "000000018",
    tags: ["registre", "site-lu", "naf-41.10A"],
    notes: "Site : https://promoteur.example",
    createdAt: "2026-12-01T09:00:00.000Z",
    updatedAt: "2026-12-01T09:00:00.000Z",
    events: [
      { id: "e1", date: "2026-12-02T09:00:00.000Z", kind: "email", summary: `${MARQUE_PREMIER} : PROMOTEUR EXEMPLE (DÉMO) — une question` },
      { id: "e2", date: "2026-12-03T10:00:00.000Z", kind: "email", summary: "Réponse reçue : « Oui, intéressant. Ça marche avec notre logiciel actuel ? » — question" },
      { id: "e3", date: "2026-12-03T10:05:00.000Z", kind: "email", summary: "ALPHA a répondu : 3 créneaux proposés." },
      { id: "e4", date: "2026-12-03T14:00:00.000Z", kind: "meeting", summary: "Rendez-vous posé par ALPHA : jeudi 10 h (invitation envoyée, copie dans ta boîte)." },
    ],
    ...o,
  }) as Prospect;

const rdv: Meeting = { id: "m1", prospectId: "p1", title: "Démo — PROMOTEUR EXEMPLE (DÉMO)", date: "2026-12-10T09:00:00.000Z", durationMin: 20, kind: "demo" as Meeting["kind"], channel: "visio", location: "", reminded: false, done: false };

test("⚠⚠ le dossier porte la conversation ENTIÈRE, dans l'ordre, et sait qui a parlé", () => {
  const d = dossierRdv(rdv, fiche());
  assert.deepEqual(d.echanges.map((e) => e.de), ["alpha", "prospect", "alpha", "alpha"]);
  // Dans la chronologie seulement : ses questions sont AUSSI recopiées en tête.
  const chrono = texteDossier(d).split("CE QUI S'EST DIT")[1];
  assert.ok(chrono.indexOf("une question") < chrono.indexOf("Oui, intéressant"), "la chronologie est à l'envers");
});

test("⚠⚠ sa question écrite arrive à l'appel, en tête", () => {
  const d = dossierRdv(rdv, fiche());
  assert.deepEqual(d.questions, ["Oui, intéressant. Ça marche avec notre logiciel actuel ?"]);
  const t = texteDossier(d);
  assert.ok(t.indexOf("SES QUESTIONS ÉCRITES") < t.indexOf("CE QUI S'EST DIT"), "ses questions doivent se lire avant le reste");
});

test("on compile ce que la fiche prouve ; ce qu'on ignore se DIT, rien n'est deviné", () => {
  const d = dossierRdv(rdv, fiche());
  assert.ok(d.qui.some((l) => l.includes("SIREN : 000000018")));
  assert.ok(d.qui.some((l) => l.includes("Site : https://promoteur.example")));
  assert.ok(d.qui.some((l) => l.startsWith("Activité déclarée : 41.10A")));
  assert.ok(!d.qui.some((l) => l.startsWith("Contact :")), "aucun nom n'est sur la fiche : le dossier n'en invente pas");
  assert.ok(d.ignore.some((l) => /nom et le rôle/.test(l)));
  assert.ok(d.ignore.some((l) => /numéro/.test(l)), "sans téléphone, il faut le dire avant un appel");
  assert.doesNotMatch(texteDossier(d), /€|\d+\s?%|garanti/i, "aucun chiffre ni promesse dans un dossier compilé");
});

test("⚠ le dossier est BRANCHÉ sous chaque RDV à venir — un module que rien n'affiche est mort", () => {
  const page = readFileSync(join(process.cwd(), "app/(app)/meetings/page.tsx"), "utf8");
  assert.match(page, /<DossierRdvPanel meeting=\{m\} prospect=\{p\} \/>/);
});
