import test from "node:test";
import assert from "node:assert/strict";
import { prospectDefaults } from "../lib/seed";
import type { Prospect } from "../lib/types";
import { CONFIGURATION_ALPHA_VEND_ALPHA as C } from "../lib/alpha-vend-alpha";
import { dansLaCible, ETAT_AUTOPILOTE_VIDE, planifier, premierMessage, adresseGenerique } from "../lib/autopilote-inscrit";
import { reglagesServeur } from "../lib/pilote-serveur";
import { codeNafValide } from "../lib/naf";

/**
 * ─────────────────────────────────────────────────────────────────────
 * LA CIBLE DU PILOTE, ET LE CHANGEMENT DE CIBLE (20/11/2026).
 *
 * Décision de Zakaria : la cible est le MAÎTRE D'OUVRAGE — le promoteur de
 * logements (avant : PME du BTP, avant encore : agences immobilières). Le
 * premier message NOMME la cible ; les fiches trouvées pour les anciennes
 * restent dans le pipe et ne doivent pas recevoir un message qui ne les vise pas.
 * ─────────────────────────────────────────────────────────────────────
 */

const MARDI_10H = new Date("2026-11-03T09:00:00Z");
const fiche = (o: Partial<Prospect>): Prospect =>
  ({ ...prospectDefaults, name: "", sector: "autre", city: "Lyon", stage: "prospect", createdAt: "2026-10-01T00:00:00.000Z", updatedAt: "2026-10-01T00:00:00.000Z", ...o }) as Prospect;

test("la cible du maître : promoteurs de logements, 10 salariés ou plus, codes NAF réels", () => {
  assert.deepEqual(C.autopilote.activites, ["41.10A"]);
  for (const c of C.autopilote.activites) assert.ok(codeNafValide(c), `${c} n'est pas un code NAF de la table INSEE`);
  assert.equal(C.autopilote.taille, "10-plus");
  assert.match(C.profil.cibleSecteur, /promoteurs/);
  // Leurs clients sont des PARTICULIERS (acquéreurs) ; ALPHA ne les trouve pas.
  assert.doesNotMatch(C.profil.metier, /trouve|trouver|vos prospects|vos clients/i);
  // ⚠ L'interdit de la verticale maîtrise d'ouvrage : leur perte n'est pas un appel manqué.
  assert.doesNotMatch(C.profil.metier, /appels? manqu|ratez|décroch/i);
  assert.match(C.profil.metier, /acquéreurs déjà rencontrés/);
});

test("⚠⚠ le premier message dit la cible (promoteurs), et ne promet que ce qu'ALPHA fait", () => {
  const exp = { profil: C.profil, agencyName: C.agencyName, city: C.ville };
  const m = premierMessage(fiche({ id: "a", company: "PROMOTEUR A (DÉMO)", email: "camille.martin@promoteur-a.example" }), { accountId: "eagleye", agencyName: C.agencyName }, exp);
  assert.match(m.body, /je m'adresse aux dirigeants \(promoteurs immobiliers\)/);
  assert.ok(m.body.includes(`Est-ce qu'${C.profil.metier}, c'est un sujet chez vous en ce moment ?`));
  assert.doesNotMatch(m.body, /je travaille avec|nos clients|garanti|appels? manqu/i);

  // ⚠ Une adresse GÉNÉRIQUE (contact@, info@…) reçoit la demande d'aiguillage :
  // une seule question, la bonne personne — mêmes interdits, même divulgation.
  const g = premierMessage(fiche({ id: "b", company: "PROMOTEUR B (DÉMO)", email: "contact@promoteur-b.example" }), { accountId: "eagleye", agencyName: C.agencyName }, exp);
  assert.match(g.subject, /à qui m'adresser/);
  assert.match(g.body, /Je m'adresse aux dirigeants \(promoteurs immobiliers\)/);
  assert.ok(g.body.includes(C.profil.metier), "le sujet n'est pas nommé : l'accueil ne sait pas à qui transmettre");
  assert.match(g.body, /qui, chez vous, suit ce sujet/);
  assert.doesNotMatch(g.body, /je travaille avec|nos clients|garanti|appels? manqu|fermer votre dossier/i);
  assert.match(g.body, /assistant|IA/i, "la divulgation IA manque");
});

test("adresseGenerique : le PREMIER segment décide ; l'inconnu reste nominatif", () => {
  for (const a of ["contact@x.example", "info@x.example", "serviceclient.realestate@x.example", "accueil-lyon@x.example", "Commercial@X.example"]) {
    assert.equal(adresseGenerique(a), true, a);
  }
  for (const a of ["camille.martin@x.example", "bascule-service-marketing@x.example", "", undefined, "c.martin@x.example"]) {
    assert.equal(adresseGenerique(a), false, String(a));
  }
});

test("dansLaCible : un code d'activité hors cible écarte, l'absence de code laisse passer", () => {
  const r = { activites: C.autopilote.activites };
  assert.equal(dansLaCible({ tags: ["registre", "naf-68.31Z"] }, r), false);
  assert.equal(dansLaCible({ tags: ["registre", "naf-41.10A"] }, r), true);
  assert.equal(dansLaCible({ tags: ["registre", "naf-43.32A"] }, r), false, "l'ancienne cible (BTP) est écartée");
  assert.equal(dansLaCible({ tags: ["import"] }, r), true);
});

test("⚠⚠ après le changement de cible, une ancienne fiche n'est ni écrite ni enrichie — une fiche de la cible l'est", () => {
  const reglages = reglagesServeur(true, {});
  const immo = fiche({ id: "immo", company: "AGENCE (DÉMO)", email: "contact@agence.example", tags: ["registre", "naf-68.31Z"] });
  const btp = fiche({ id: "btp", company: "PROMOTEUR (DÉMO)", email: "contact@promoteur.example", tags: ["registre", "naf-41.10A"], createdAt: "2026-10-02T00:00:00.000Z" });
  const plan = planifier([immo, btp], reglages, ETAT_AUTOPILOTE_VIDE, { boite: true, cleDropcontact: true, lectureSite: true }, MARDI_10H);
  assert.equal(plan.ecrire, "btp");
  const seule = planifier([immo], reglages, ETAT_AUTOPILOTE_VIDE, { boite: true, cleDropcontact: true, lectureSite: true }, MARDI_10H);
  assert.equal(seule.ecrire, null, "une agence immobilière ne reçoit pas un message adressé aux promoteurs");
  const sansEmail = fiche({ id: "immo2", tags: ["registre", "a-joindre", "naf-68.31Z"], siren: "000000018" });
  const p2 = planifier([sansEmail], reglages, ETAT_AUTOPILOTE_VIDE, { boite: true, cleDropcontact: true }, MARDI_10H);
  assert.deepEqual(p2.lancerEnrichissement, [], "on ne dépense pas un crédit Dropcontact sur l'ancienne cible");
});
