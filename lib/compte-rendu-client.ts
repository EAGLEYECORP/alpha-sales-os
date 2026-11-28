import type { Prospect } from "./types";
import { MARQUE_PREMIER, MARQUE_RELANCE, type EntreeJournal } from "./autopilote-inscrit";
import { TAG_A_TRAITER } from "./reponses-inscrit";

/**
 * ─────────────────────────────────────────────────────────────────────
 * LE COMPTE RENDU DE LA SEMAINE, POUR LE CLIENT (28/11/2026).
 *
 * Le dernier maillon du service « on fait votre prospection » : le client ne
 * vient pas lire notre écran, il reçoit ce qui a été fait en son nom. On
 * compte ce qui est CONSIGNÉ dans son CRM — pas une estimation, pas un taux.
 *
 * ⚠ Aucun montant, aucun pourcentage : « 12 emails, 2 réponses, 1 rendez-vous »
 * se vérifie fiche par fiche ; « 16 % de réponse » sur douze envois est du bruit
 * qu'on présenterait comme une mesure.
 * ⚠ Zéro se dit zéro, et ce qui attend le client se dit EN PREMIER : c'est la
 * seule ligne du compte rendu qui lui demande un geste.
 * ⚠ Les réponses viennent du journal du pilote, qui garde ses 80 dernières
 * lignes : sur une semaine très chargée, le chiffre est un PLANCHER, et le
 * texte le dit dans ce cas.
 * ─────────────────────────────────────────────────────────────────────
 */

export const SEMAINE_MS = 7 * 86_400_000;

export interface CompteRendu {
  debut: string;
  fin: string;
  premiers: number;
  relances: number;
  appels: number;
  rendezVous: number;
  reponsesTraitees: number;
  /** Fiches qui attendent une décision du client, aujourd'hui. */
  aDecider: { id: string; societe: string }[];
  /** Le journal ne couvre peut-être pas toute la semaine. */
  journalTronque: boolean;
}

export function compteRendu(prospects: Prospect[], journal: EntreeJournal[], maintenant: Date, journalMax = 80): CompteRendu {
  const fin = maintenant.getTime();
  const debut = fin - SEMAINE_MS;
  const dansLaSemaine = (iso: string) => {
    const t = Date.parse(iso);
    return Number.isFinite(t) && t > debut && t <= fin;
  };
  let premiers = 0;
  let relances = 0;
  let appels = 0;
  let rendezVous = 0;
  for (const p of prospects) {
    for (const e of p.events ?? []) {
      if (!dansLaSemaine(e.date)) continue;
      if (e.kind === "email" && e.summary.startsWith(MARQUE_PREMIER)) premiers++;
      else if (e.kind === "email" && e.summary.startsWith(MARQUE_RELANCE)) relances++;
      else if (e.kind === "appel") appels++;
      else if (e.kind === "meeting") rendezVous++;
    }
  }
  const reponsesTraitees = journal.filter((j) => j.type === "repond" && dansLaSemaine(j.le)).length;
  const plusAncien = journal.reduce<number>((m, j) => Math.min(m, Date.parse(j.le) || m), fin);
  const aDecider = prospects
    .filter((p) => (p.tags ?? []).includes(TAG_A_TRAITER) && p.stage !== "signe" && p.stage !== "perdu")
    .map((p) => ({ id: p.id, societe: p.company }));
  return {
    debut: new Date(debut).toISOString(),
    fin: maintenant.toISOString(),
    premiers,
    relances,
    appels,
    rendezVous,
    reponsesTraitees,
    aDecider,
    journalTronque: journal.length >= journalMax && plusAncien > debut,
  };
}

const date = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
const n = (x: number, un: string, plusieurs: string) => `${x} ${x > 1 ? plusieurs : un}`;

/** Le texte envoyé au client, tel quel. Signé par qui opère, jamais deviné. */
export function texteCompteRendu(c: CompteRendu, signataire: string): string {
  const lignes = [`Bonjour,`, "", `Voici ce qui a été fait pour vous du ${date(c.debut)} au ${date(c.fin)}.`, ""];
  if (c.aDecider.length) {
    lignes.push(`À décider de votre côté (${c.aDecider.length}) :`);
    for (const a of c.aDecider.slice(0, 10)) lignes.push(`- ${a.societe} a répondu et attend votre réponse (prix, signature ou question).`);
    if (c.aDecider.length > 10) lignes.push(`- et ${c.aDecider.length - 10} autre(s).`);
    lignes.push("");
  } else {
    lignes.push("Rien n'attend de décision de votre part cette semaine.", "");
  }
  lignes.push(
    "Le travail fait :",
    `- ${n(c.premiers, "premier email envoyé", "premiers emails envoyés")}`,
    `- ${n(c.relances, "relance envoyée", "relances envoyées")}`,
    `- ${n(c.appels, "appel passé", "appels passés")}`,
    `- ${n(c.reponsesTraitees, "réponse traitée", "réponses traitées")}${c.journalTronque ? " (au moins : le journal ne remonte pas toute la semaine)" : ""}`,
    `- ${n(c.rendezVous, "rendez-vous posé", "rendez-vous posés")} dans votre agenda`,
    "",
    "Chaque chiffre correspond à une fiche dans votre ALPHA : vous pouvez tout vérifier.",
    "",
    signataire.trim() || "L'équipe qui opère votre ALPHA",
  );
  return lignes.join("\n");
}
