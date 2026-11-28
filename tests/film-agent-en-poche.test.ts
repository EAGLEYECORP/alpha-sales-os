import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { INTERDITS, textesRetiresTropTot, tweens, verifierNomsEnCapitales, visibleDe } from "./film-outils";
import { MODES, MODE_DEFAUT_INSCRIT, modeActif } from "../lib/modes-mobile";
import { pageOuverteAuVisiteur } from "../lib/entitlements";

/**
 * ─────────────────────────────────────────────────────────────────────
 * LE FILM « TON AGENT, DANS TA POCHE » (28/11/2026) — le premier jour d'un
 * nouveau client, sur le téléphone, filmé sur l'app servie à un VISITEUR.
 *
 * Il a servi avant d'exister, comme les précédents : en préparant les captures,
 * la carte de validation disait « Le client valide le premier email » à un
 * inscrit qui se sert d'ALPHA pour lui-même — il EST le client. Reformulée dans
 * `lib/validation-client.ts` et `components/autopilote/validation-client-panel.tsx`.
 *
 * Ce qui peut mentir dans ce film, et que ce test refuse : un texte retiré trop
 * tôt ; un interdit ; une donnée qui ressemble à une vraie ; une phrase sans le
 * code qui la tient ; la promesse « dans ta poche » sans la frontière (en ligne,
 * il travaille tant qu'ALPHA est ouvert) ; un lien vers une porte fermée.
 * ─────────────────────────────────────────────────────────────────────
 */

const RACINE = process.cwd();
const DOSSIER = join(RACINE, "scripts/video/compositions/agent-en-poche");
const html = readFileSync(join(DOSSIER, "index.html"), "utf8");
const visible = visibleDe(html);
const duree = Number(html.match(/data-composition-id="main"[^>]*data-duration="([\d.]+)"/)?.[1]);
const donnees = JSON.parse(readFileSync(join(DOSSIER, "donnees.json"), "utf8"));
const partition = JSON.parse(readFileSync(join(RACINE, "scripts/video/partitions/agent-en-poche.json"), "utf8")) as { duree: number };

test("⚠⚠ chaque texte reste posé le temps de le lire", () => {
  const { fautifs, mesures } = textesRetiresTropTot(html, duree);
  assert.ok(mesures >= 10, `seulement ${mesures} textes mesurés — le test ne regarde plus le film`);
  assert.deepEqual(fautifs, []);
});

test("aucun interdit, noms d'agents en capitales, mention « illustratif » à l'écran", () => {
  for (const [motif, raison] of INTERDITS) assert.doesNotMatch(visible, motif, raison);
  verifierNomsEnCapitales(visible);
  assert.match(visible, /EXEMPLES ILLUSTRATIFS/);
  assert.equal(partition.duree, duree, "la bande-son n'a pas la durée du film");
  assert.ok(duree <= 33, "au-delà de 33 s, on ne garde plus personne");
});

test("⚠⚠ la promesse « dans ta poche » porte sa frontière", () => {
  // Décision du 21/10 : en ligne, ALPHA travaille dans le navigateur, onglet ouvert.
  assert.match(visible, /tant qu'ALPHA est ouvert/, "le film promettrait un agent qui travaille app fermée");
});

test("⚠ le lien du film ouvre une porte au visiteur, et la barre filmée est celle d'un inscrit", () => {
  const lien = visible.match(/alphasalesos\.eagleyecorp\.fr(\/[a-z-]+)/)?.[1];
  assert.ok(lien, "aucun lien dans le film");
  assert.ok(pageOuverteAuVisiteur(lien!), `${lien} n'est pas ouvert à un visiteur sans compte — le film enverrait vers un mur`);
  assert.equal(modeActif(null, false).id, MODE_DEFAUT_INSCRIT);
  assert.deepEqual(MODES.find((m) => m.id === MODE_DEFAUT_INSCRIT)!.routes, ["/travail", "/trouver", "/autopilote", "/appels", "/meetings"],
    "la barre du bas a changé : refaire la capture de fin");
});

test("les données du tournage sont fictives : site .example, entreprises « (DÉMO) », SIREN de test", () => {
  assert.match(donnees.site, /\.example$/);
  assert.match(donnees.proposition.agencyName, /\(démo\)/i);
  for (const e of donnees.registre.results) {
    assert.match(e.nom_complet, /\(DÉMO\)$/, `${e.nom_complet} ressemble à une vraie société`);
    assert.match(e.siren, /^0000000\d\d$/, "un SIREN réel serait une vraie entreprise");
  }
});

test("⚠ chaque phrase nomme le fichier qui la tient, et la frappe a une capture par lettre", () => {
  for (const [, f] of html.matchAll(/→ (lib\/[\w/.-]+\.ts)/g)) {
    assert.doesNotThrow(() => readFileSync(join(RACINE, f)), `${f} est cité par le film et n'existe plus`);
  }
  const lettres = donnees.site.length;
  const frappes = [...html.matchAll(/caps\/site-(\d\d)\.png/g)].map((m) => Number(m[1]));
  assert.deepEqual(frappes, Array.from({ length: lettres + 1 }, (_, i) => i), "la frappe saute des lettres : elle serait simulée");
  const montrees = tweens(html).filter((p) => /^#f\d\d$/.test(p.cible) && p.versOpacite === 1).length;
  assert.equal(montrees, lettres + 1, "chaque capture de frappe doit être montrée");
});

test("⚠ le post passe par les mêmes interdits que le film, et dit la même frontière", () => {
  const post = readFileSync(join(RACINE, "marketing/post-agent-en-poche-2026-11-28.md"), "utf8").split("## Version française")[1];
  assert.ok(post, "le post a perdu sa version française");
  for (const [motif, raison] of INTERDITS) assert.doesNotMatch(post, motif, raison);
  verifierNomsEnCapitales(post);
  assert.match(post, /tant qu'ALPHA est ouvert/);
  assert.match(post, /as long as ALPHA is open/);
  assert.match(post, /exemples illustratifs/i);
  assert.ok(post.includes("alphasalesos.eagleyecorp.fr/bienvenue"), "le post et le film n'envoient pas au même endroit");
});
