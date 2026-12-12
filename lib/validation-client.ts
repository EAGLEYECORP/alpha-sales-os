import { empreinte } from "./apprentissage";
import { premierMessage } from "./autopilote-inscrit";
import type { ExpediteurInscrit } from "./approche-ecrite";
import type { Prospect } from "./types";
import type { VerticalPlaybook } from "./playbook";
import { prospectDefaults } from "./seed";

/**
 * ─────────────────────────────────────────────────────────────────────
 * LE CLIENT VALIDE CE QUI PART EN SON NOM — avant le premier email, avant le
 * premier appel (décision de Zakaria, 28/11/2026 : « un compte ALPHA par
 * client, 30 % de commission »).
 *
 * Le service : le client donne son site, on trouve sa cible, on règle SON
 * ALPHA, il valide le modèle d'email, on envoie depuis SA boîte, il valide le
 * script d'appel, on appelle, il reçoit le compte rendu. Ce module tient les
 * deux portes « il valide ».
 *
 * ⚠ La validation porte sur le TEXTE EXACT, pas sur son nom : on garde
 * l'empreinte (`empreinte`, lib/apprentissage.ts — 32 bits, contre l'OUBLI, pas
 * contre un adversaire). Changer son profil change le message, donc l'empreinte,
 * donc la validation tombe d'elle-même. Même règle que
 * `lib/validation-partenaire.ts` : un accord attaché au nom « le modèle d'email »
 * survivrait à sa réécriture, et tout le monde croirait le contrôle fait.
 *
 * ⚠ Une validation porte un NOM de personne et un canal. Sans nom, c'est une
 * case qu'on coche soi-même — et c'est NOUS qui tenons le compte du client.
 * « Untel a validé le 28/11 par email » se vérifie ; « validé » ne se vérifie pas.
 *
 * ⚠ Le compte MAÎTRE n'est pas concerné : c'est notre marque et notre décision.
 *
 * ⚠ Les mots servent DEUX lecteurs (vu au tournage du 28/11) : l'inscrit qui se
 * sert d'ALPHA pour lui-même valide SON email ; nous, quand nous opérons le compte
 * d'un client, faisons valider le client. « Le client valide » était faux pour le
 * premier — il est le client. Les phrases nomment donc le TEXTE, jamais le valideur.
 * ─────────────────────────────────────────────────────────────────────
 */

export type CanalAccord = "email" | "visio" | "telephone" | "sur-place";
export const CANAUX_ACCORD: { id: CanalAccord; label: string }[] = [
  { id: "email", label: "par email" },
  { id: "visio", label: "en visio" },
  { id: "telephone", label: "au téléphone" },
  { id: "sur-place", label: "sur place" },
];

export interface AccordClient {
  empreinte: string;
  /** Qui a validé chez le client : un nom de personne. */
  par: string;
  canal: CanalAccord;
  /** ISO. */
  le: string;
}

export interface AccordsClient {
  email?: AccordClient;
  script?: AccordClient;
}

export type EtatAccord = "jamais" | "valide" | "perime";

/** La fiche modèle : ce que le client relit, sans le nom d'une vraie société. */
export const SOCIETE_MODELE = "[Nom de la société]";

function ficheModele(email: string): Prospect {
  return {
    ...prospectDefaults,
    id: "modele-validation",
    company: SOCIETE_MODELE,
    name: "",
    email,
    sector: "autre",
    city: "",
    stage: "prospect",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  } as Prospect;
}

/**
 * Le premier message tel que le pilote l'enverra (même fonction, `premierMessage`),
 * sur une fiche modèle. Le pied « STOP » et la signature sont ajoutés par le
 * rendu du serveur, comme pour chaque envoi.
 */
export function gabaritEmail(
  s: { accountId?: string; closerName?: string; agencyName?: string; bookingUrl?: string },
  inscrit: ExpediteurInscrit | null,
): { subject: string; body: string; texte: string } {
  // ⚠ DEUX messages partent selon l'adresse trouvée (nominative, ou générique :
  // contact@, info@… — `adresseGenerique`). L'accord porte sur les DEUX textes
  // exacts : n'en montrer qu'un ferait partir l'autre sans que personne l'ait lu.
  const m = premierMessage(ficheModele("prenom.nom@exemple.example"), s, inscrit);
  const g = premierMessage(ficheModele("contact@exemple.example"), s, inscrit);
  const deux = m.body !== g.body;
  const texte = deux
    ? `Quand l'adresse est celle d'une personne :\n\nObjet : ${m.subject}\n\n${m.body}\n\n— — —\n\nQuand l'adresse est générique (contact@, info@…) :\n\nObjet : ${g.subject}\n\n${g.body}`
    : `Objet : ${m.subject}\n\n${m.body}`;
  return { ...m, texte };
}

/** Où en est l'accord du client sur CE texte. */
export function etatAccord(accord: AccordClient | undefined, texte: string): EtatAccord {
  if (!accord) return "jamais";
  return accord.empreinte === empreinte(texte) ? "valide" : "perime";
}

/** L'accord, ou le motif du refus. Un nom de deux lettres n'est pas un nom. */
export function poserAccord(texte: string, par: string, canal: CanalAccord, maintenant: Date): AccordClient | { refus: string } {
  const nom = par.trim();
  if (nom.length < 3) return { refus: "Écris le nom de la personne qui valide." };
  if (!texte.trim()) return { refus: "Il n'y a pas de texte à valider." };
  return { empreinte: empreinte(texte), par: nom.slice(0, 80), canal, le: maintenant.toISOString() };
}

/** La phrase d'état, dite telle quelle à l'écran et dans les attentes du pilote. */
export function phraseAccord(etat: EtatAccord, quoi: "le modèle d'email" | "le script d'appel", accord?: AccordClient): string {
  if (etat === "valide" && accord) {
    const canal = CANAUX_ACCORD.find((c) => c.id === accord.canal)?.label ?? "";
    return `Validé par ${accord.par} ${canal}, le ${new Date(accord.le).toLocaleDateString("fr-FR")}.`;
  }
  if (etat === "perime") return `${quoi[0].toUpperCase()}${quoi.slice(1)} avait été validé, mais le texte a changé depuis : il faut le revalider.`;
  return `${quoi[0].toUpperCase()}${quoi.slice(1)} n'est pas encore validé.`;
}

/** Ce que le pilote d'un INSCRIT a le droit d'envoyer : rien tant que le modèle n'est pas validé. */
export function envoiAutorise(accords: AccordsClient | undefined, texteEmail: string): boolean {
  return etatAccord(accords?.email, texteEmail) === "valide";
}

/**
 * Le script d'appel tel que `/appels` l'affiche — critère, ouverture,
 * diagnostic, miroir. Ce qui se PRONONCE au nom du client : c'est ce texte-là
 * qu'il valide, pas le nom de la verticale.
 */
export function texteScript(v: Pick<VerticalPlaybook, "label" | "criterion" | "opener" | "diagnostic" | "mirror">): string {
  return [
    `Script — ${v.label}`,
    `Critère : ${v.criterion}`,
    "",
    ...v.opener.map((s, i) => `${i + 1}. ${s.label} : « ${s.line} »`),
    "",
    "Questions de diagnostic :",
    ...v.diagnostic.map((q) => `- « ${q} »`),
    "",
    `Le miroir : « ${v.mirror} »`,
  ].join("\n");
}
