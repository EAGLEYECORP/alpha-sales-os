import type { Meeting, Prospect } from "./types";
import { sirenDeLaFiche } from "./siren";
import { siteDeLaFiche } from "./email-publie";
import { libelleNaf } from "./naf";
import { MARQUE_PREMIER, MARQUE_RELANCE } from "./autopilote-inscrit";

/**
 * ─────────────────────────────────────────────────────────────────────
 * LE DOSSIER DU RENDEZ-VOUS — ce que l'humain lit avant de décrocher
 * (12/12/2026, décision de Zakaria : « l'humain n'a plus qu'à prendre l'appel,
 * avec toute l'info sur le client »).
 *
 * ALPHA trouve l'entreprise, lui écrit, lit sa réponse et pose le rendez-vous.
 * Rien ne rassemblait ensuite ce qu'il a appris : l'humain arrivait à l'appel
 * avec un titre d'agenda, et devait reconstituer la conversation en ouvrant la
 * fiche, puis la chronologie, puis ses emails.
 *
 * ⚠ ON COMPILE, ON N'INVENTE RIEN. Chaque ligne vient de la fiche (registre,
 * site lu, chronologie) ; ce qu'on ne sait pas se DIT dans « ce qu'on ignore »
 * — un nom de contact deviné, une taille supposée, un besoin « probable » se
 * liraient comme des faits juste avant l'appel, au pire moment pour se tromper.
 * ⚠ Le dossier est INTERNE : il ne va jamais dans l'invitation, qui part au
 * prospect (`lib/reponses-inscrit.ts`, copie à l'expéditeur seul).
 * ─────────────────────────────────────────────────────────────────────
 */

export interface LigneEchange {
  date: string;
  /** Qui parle : ALPHA (nos messages), le prospect (ses réponses), ou un fait noté. */
  de: "alpha" | "prospect" | "note";
  texte: string;
}

export interface DossierRdv {
  titre: string;
  quand: string;
  canal: string;
  qui: string[];
  source: string[];
  echanges: LigneEchange[];
  /** Ce qu'il a demandé par écrit et qui attend une réponse de vive voix. */
  questions: string[];
  objectif: string[];
  /** Ce qu'on ne sait pas — à demander pendant l'appel, jamais à supposer. */
  ignore: string[];
}

const ECHANGES_MAX = 12;
const REPONSE = /^Réponse reçue : « ([\s\S]*?) »/;

function canalDe(m: Meeting): string {
  const c: Record<Meeting["channel"], string> = { appel: "téléphone", visio: "visio", physique: "sur place" };
  return c[m.channel] ?? m.channel;
}

function deQui(summary: string): LigneEchange["de"] {
  if (REPONSE.test(summary)) return "prospect";
  if (summary.startsWith(MARQUE_PREMIER) || summary.startsWith(MARQUE_RELANCE) || summary.startsWith("ALPHA a répondu") || summary.startsWith("Rendez-vous posé par ALPHA")) return "alpha";
  return "note";
}

export function dossierRdv(m: Meeting, p: Prospect): DossierRdv {
  const siren = sirenDeLaFiche(p);
  const site = siteDeLaFiche(p);
  const activites = (p.tags ?? [])
    .filter((t) => t.startsWith("naf-"))
    .map((t) => {
      const code = t.slice(4);
      return `${code}${libelleNaf(code) ? ` — ${libelleNaf(code)}` : ""}`;
    });

  const qui = [
    `${p.company}${p.city ? `, ${p.city}` : ""}`,
    ...(p.name?.trim() ? [`Contact : ${p.name.trim()}`] : []),
    ...(p.email ? [`Email : ${p.email}`] : []),
    ...(p.phone ? [`Téléphone : ${p.phone}`] : []),
    ...(siren ? [`SIREN : ${siren}`] : []),
    ...(site ? [`Site : ${site}`] : []),
    ...activites.map((a) => `Activité déclarée : ${a}`),
  ];

  const tags = p.tags ?? [];
  const source = [
    tags.includes("registre") ? "Trouvée au registre officiel des entreprises." : null,
    tags.some((t) => t.startsWith("pc-")) ? "Trouvée par un permis de construire (opération en cours)." : null,
    tags.includes("site-lu") ? "Son site a été lu ; l'email vient de ce qu'elle publie." : null,
    p.createdAt ? `Fiche créée le ${new Date(p.createdAt).toLocaleDateString("fr-FR")}.` : null,
  ].filter((x): x is string => Boolean(x));

  const evts = [...(p.events ?? [])]
    .filter((e) => e.kind === "email" || e.kind === "meeting" || e.kind === "appel" || e.kind === "note")
    .sort((a, b) => a.date.localeCompare(b.date));
  const echanges: LigneEchange[] = evts.slice(-ECHANGES_MAX).map((e) => ({ date: e.date, de: deQui(e.summary), texte: e.summary }));

  // Ses questions : ce qu'il a ÉCRIT et qui porte un point d'interrogation.
  const questions = evts
    .map((e) => REPONSE.exec(e.summary)?.[1] ?? "")
    .filter((t) => t.includes("?"))
    .slice(-5);

  const ignore = [
    p.name?.trim() ? null : "Le nom et le rôle de la personne qui sera au bout du fil : demande-les en ouvrant.",
    p.phone ? null : "Son numéro : si l'appel est au téléphone, il faut l'obtenir avant (réponds à son email).",
    site ? null : "Son site n'a pas été lu : on ne sait rien de son offre au-delà du registre.",
    "Son budget, son outil actuel et qui décide : rien de tout ça n'est écrit, tout se demande.",
  ].filter((x): x is string => Boolean(x));

  return {
    titre: m.title || p.company,
    quand: new Date(m.date).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }),
    canal: canalDe(m),
    qui,
    source,
    echanges,
    questions,
    objectif: [
      "Comprendre comment il traite aujourd'hui les demandes et les contacts qu'il a déjà, avant de montrer quoi que ce soit.",
      "Répondre d'abord à ses questions écrites, s'il en a posé.",
      "Jamais de prix avant la démonstration, sauf s'il l'a déjà demandé par écrit.",
      "Finir sur une suite datée, décidée avec lui.",
    ],
    ignore,
  };
}

/** Le dossier en texte, à copier ou à garder à l'écran pendant l'appel. */
export function texteDossier(d: DossierRdv): string {
  const de = { alpha: "ALPHA", prospect: "LUI", note: "noté" } as const;
  return [
    `DOSSIER — ${d.titre}`,
    `${d.quand} · ${d.canal}`,
    "",
    "QUI",
    ...d.qui.map((l) => `- ${l}`),
    ...(d.source.length ? ["", "D'OÙ VIENT LA FICHE", ...d.source.map((l) => `- ${l}`)] : []),
    ...(d.questions.length ? ["", "SES QUESTIONS ÉCRITES (à traiter en premier)", ...d.questions.map((q) => `- « ${q} »`)] : []),
    "",
    "CE QUI S'EST DIT",
    ...(d.echanges.length
      ? d.echanges.map((e) => `- ${new Date(e.date).toLocaleDateString("fr-FR")} · ${de[e.de]} · ${e.texte}`)
      : ["- Rien n'est consigné sur la fiche."]),
    "",
    "L'APPEL",
    ...d.objectif.map((l) => `- ${l}`),
    "",
    "CE QU'ON IGNORE (à demander, jamais à supposer)",
    ...d.ignore.map((l) => `- ${l}`),
  ].join("\n");
}
