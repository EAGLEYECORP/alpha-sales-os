import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { prospectDefaults } from "../lib/seed";
import type { Prospect } from "../lib/types";
import { ETAT_AUTOPILOTE_VIDE, MARQUE_PREMIER, MARQUE_RELANCE, REGLAGES_AUTOPILOTE_DEFAUT, planifier, type EntreeJournal } from "../lib/autopilote-inscrit";
import { SOCIETE_MODELE, envoiAutorise, etatAccord, gabaritEmail, phraseAccord, poserAccord, texteScript } from "../lib/validation-client";
import { compteRendu, texteCompteRendu } from "../lib/compte-rendu-client";
import { TAG_A_TRAITER } from "../lib/reponses-inscrit";

/**
 * Le service « on fait votre prospection » (28/11/2026) : le client valide le
 * texte EXACT avant qu'il parte en son nom, et reçoit le compte rendu.
 */

const MARDI_10H = new Date("2026-11-03T09:00:00Z");
const fiche = (o: Partial<Prospect>): Prospect =>
  ({ ...prospectDefaults, id: "p1", name: "", company: "SOCIETE A (DÉMO)", sector: "autre", city: "Lyon", stage: "prospect", createdAt: "2026-10-01T00:00:00.000Z", updatedAt: "2026-10-01T00:00:00.000Z", ...o }) as Prospect;
const R = { ...REGLAGES_AUTOPILOTE_DEFAUT, actif: true, activites: ["41.10A"], zone: "69" };
const inscrit = { profil: { poste: "dirigeant", metier: "des cuisines sur mesure", cibleSecteur: "promoteurs immobiliers", cibleRole: "dirigeants", cibleZone: "Rhône" }, agencyName: "CUISINES (DÉMO)", city: "Lyon" } as never;
const exp = { accountId: "client", agencyName: "CUISINES (DÉMO)" };

test("le modèle à valider est le premier message réel, sur une société fictive", () => {
  const g = gabaritEmail(exp, inscrit);
  assert.ok(g.texte.includes(SOCIETE_MODELE));
  assert.ok(g.body.includes("des cuisines sur mesure"), "c'est SON offre qu'il relit");
  assert.match(g.body, /assistant IA/);
});

test("⚠⚠ sans accord du client, le pilote n'écrit à personne ; avec, il écrit", () => {
  const p = [fiche({ email: "contact@societe-a.example" })];
  const bloque = planifier(p, R, ETAT_AUTOPILOTE_VIDE, { boite: true, cleDropcontact: false, envoiValide: false }, MARDI_10H);
  assert.equal(bloque.ecrire, null);
  assert.equal(bloque.relancer, null);
  assert.ok(bloque.attentes.some((a) => /premier email n'est pas validé/.test(a)));
  const ok = planifier(p, R, ETAT_AUTOPILOTE_VIDE, { boite: true, cleDropcontact: false, envoiValide: true }, MARDI_10H);
  assert.equal(ok.ecrire, "p1");
  // Le maître (aucune validation requise) écrit comme avant.
  assert.equal(planifier(p, R, ETAT_AUTOPILOTE_VIDE, { boite: true, cleDropcontact: false }, MARDI_10H).ecrire, "p1");
});

test("⚠⚠ l'accord porte sur le TEXTE EXACT : changer l'offre le fait tomber", () => {
  const texte = gabaritEmail(exp, inscrit).texte;
  const a = poserAccord(texte, "Camille Exemple", "email", MARDI_10H);
  assert.ok(!("refus" in a));
  if ("refus" in a) return;
  assert.equal(etatAccord(a, texte), "valide");
  assert.ok(envoiAutorise({ email: a }, texte));
  const autre = gabaritEmail(exp, { ...(inscrit as object), profil: { ...(inscrit as { profil: object }).profil, metier: "des fenêtres" } } as never).texte;
  assert.equal(etatAccord(a, autre), "perime");
  assert.equal(envoiAutorise({ email: a }, autre), false);
  assert.equal(envoiAutorise(undefined, texte), false, "jamais validé ⇒ rien ne part");
  assert.match(phraseAccord("perime", "le modèle d'email", a), /revalider/);
  assert.match(phraseAccord("valide", "le modèle d'email", a), /Camille Exemple/);
});

test("une validation porte un nom de personne", () => {
  assert.ok("refus" in poserAccord("texte", "  ", "email", MARDI_10H));
  assert.ok("refus" in poserAccord("texte", "ok", "email", MARDI_10H));
});

test("le script validé est celui qu'affiche /appels (critère, ouverture, diagnostic, miroir)", () => {
  const t = texteScript({ label: "Cuisines", criterion: "c", opener: [{ label: "Accroche", line: "Bonjour" }], diagnostic: ["Combien ?"], mirror: "m" } as never);
  for (const bout of ["Cuisines", "Critère : c", "« Bonjour »", "« Combien ? »", "« m »"]) assert.ok(t.includes(bout), bout);
});

test("⚠ câblage : le moteur d'un inscrit passe l'accord au pilote, les écrans montrent les cartes", () => {
  const moteur = readFileSync("components/autopilote/moteur-autopilote.tsx", "utf8");
  assert.match(moteur, /envoiAutorise\(etatCourant\(\)\.reglages\.accordsClient, gabaritEmail\(/);
  assert.match(moteur, /passagePilote\(portes, \{ boite, envoiValide \}\)/);
  assert.match(readFileSync("app/(app)/autopilote/page.tsx", "utf8"), /!maitre && <AccordEmailPilote/);
  assert.match(readFileSync("app/(app)/appels/page.tsx", "utf8"), /!maitre && <AccordScriptAppel/);
  assert.match(readFileSync("lib/pilote-executeur.ts", "utf8"), /envoiValide: capacites\.envoiValide/);
});

test("le compte rendu compte ce qui est consigné, dit d'abord ce qui attend le client, sans pourcentage", () => {
  const il = (j: number) => new Date(MARDI_10H.getTime() - j * 86_400_000).toISOString();
  const prospects = [
    fiche({ id: "a", company: "A (DÉMO)", events: [{ id: "1", date: il(1), kind: "email", summary: `${MARQUE_PREMIER} : x` }, { id: "2", date: il(10), kind: "email", summary: `${MARQUE_PREMIER} : vieux` }] }),
    fiche({ id: "b", company: "B (DÉMO)", tags: [TAG_A_TRAITER], events: [{ id: "3", date: il(2), kind: "email", summary: `${MARQUE_RELANCE} (n°1) : y` }, { id: "4", date: il(2), kind: "meeting", summary: "RDV" }, { id: "5", date: il(3), kind: "appel", summary: "appel" }] }),
  ];
  const journal: EntreeJournal[] = [{ le: il(1), type: "repond", texte: "B : créneaux envoyés" }];
  const c = compteRendu(prospects, journal, MARDI_10H);
  assert.deepEqual([c.premiers, c.relances, c.appels, c.rendezVous, c.reponsesTraitees], [1, 1, 1, 1, 1]);
  assert.deepEqual(c.aDecider.map((x) => x.societe), ["B (DÉMO)"]);
  const t = texteCompteRendu(c, "Zakaria");
  assert.ok(t.indexOf("À décider") < t.indexOf("Le travail fait"));
  assert.doesNotMatch(t, /%|€/);
  assert.match(t, /1 premier email envoyé/);
  const vide = texteCompteRendu(compteRendu([], [], MARDI_10H), "");
  assert.match(vide, /0 premier email envoyé/);
  assert.match(vide, /Rien n'attend de décision/);
});

test("⚠⚠ l'accord du client couvre les DEUX messages : adresse nominative ET adresse générique", () => {
  const inscrit = { profil: { poste: "solo" as const, metier: "le nettoyage de bureaux", cibleSecteur: "PME", cibleRole: "dirigeants", cibleZone: "" }, agencyName: "Clair Net (démo)", city: "" };
  const t = gabaritEmail({ agencyName: "Clair Net (démo)" }, inscrit).texte;
  assert.match(t, /Est-ce que le nettoyage de bureaux, c'est un sujet/, "le message nominatif manque au texte validé");
  assert.match(t, /qui, chez vous, suit ce sujet/, "l'aiguillage partirait sans avoir été validé");
});
