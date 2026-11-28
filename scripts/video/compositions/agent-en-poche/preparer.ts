/**
 * Prépare les RÉPONSES RÉSEAU du film « Ton agent, dans ta poche » (28/11/2026).
 *
 * ⚠ On remplace la réponse du réseau, jamais l'app : la lecture du site est
 * produite par le VRAI `lireSite` + `propositionDepuisLecture` sur les pages
 * d'un site FICTIF (domaine `.example`, RFC 2606) ; le registre rend des
 * entreprises fictives, SIREN de test hors registre (ceux des tests), « (DÉMO) »
 * dans le nom. Rien ici ne désigne une vraie société ni une vraie personne.
 *
 *   npx tsx scripts/video/compositions/agent-en-poche/preparer.ts
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { lireSite, propositionDepuisLecture } from "../../../../lib/lecture-site";

const SITE = "https://clairnet.example";
const accueil = `<html><head><title>Clair Net (démo) — nettoyage de bureaux</title>
<meta name="description" content="Nettoyage de bureaux pour les entreprises et professionnels du Rhône."></head>
<body><h1>Clair Net (démo)</h1><p>Nettoyage de bureaux pour les entreprises et professionnels. Des locaux propres chaque matin, sans y penser.</p>
<p>Nous intervenons pour les PME, les cabinets et les agences de la métropole.</p>
<a href="/contact">Contact</a><a href="/mentions-legales">Mentions légales</a></body></html>`;
const contact = `<html><body><h1>Contact</h1><p>Clair Net (démo), Lyon. Clients professionnels uniquement.</p></body></html>`;

const lecture = lireSite([
  { url: SITE + "/", html: accueil },
  { url: SITE + "/contact", html: contact },
]);
const proposition = propositionDepuisLecture(lecture);

/** Clé de Luhn : les SIREN de test hors registre (vérifiés pour les tests). */
const SIRENS = ["000000018", "000000034", "000000042", "000000059"];
const NOMS = ["CABINET COMPTABLE DES TERRASSES (DÉMO)", "AUDIT CONSEIL RIVE GAUCHE (DÉMO)", "EXPERTISE ET CHIFFRES (DÉMO)", "BILAN PLUS (DÉMO)"];
const VILLES: [string, string][] = [["69003", "LYON"], ["69100", "VILLEURBANNE"], ["69006", "LYON"], ["69500", "BRON"]];
const results = SIRENS.map((siren, i) => {
  const [cp, ville] = VILLES[i];
  const et = { siret: `${siren}00011`, adresse: `${10 + i} RUE DE LA DEMO ${cp} ${ville}`, code_postal: cp, departement: "69", libelle_commune: ville, activite_principale: "69.20Z", etat_administratif: "A", statut_diffusion_etablissement: "O" };
  return {
    siren, nom_complet: NOMS[i], nom_raison_sociale: NOMS[i], activite_principale: "69.20Z", etat_administratif: "A",
    statut_diffusion: "O", tranche_effectif_salarie: ["11", "12", "11", "21"][i], date_creation: "2012-05-01",
    siege: et, matching_etablissements: [et], dirigeants: [], complements: { est_entrepreneur_individuel: false },
  };
});
const registre = { results, total_results: results.length, page: 1, per_page: 25, total_pages: 1 };

writeFileSync(join(__dirname, "donnees.json"), JSON.stringify({ site: "clairnet.example", lecture, proposition, registre }, null, 2) + "\n");
console.log(JSON.stringify({ proposition, clienteles: lecture.clienteles.map((c) => c.libelle), manques: lecture.manques }, null, 2));
