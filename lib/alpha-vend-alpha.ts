import type { ProfilOperateur } from "./profil-operateur";
import { OFFRE_CLIENT_FONDATEUR, PACK_SETUP_HT, PRIX_SIEGE_HT, SOCLE_PLATEFORME_HT, placesFondateurRestantes } from "./offres-publiques";
import { PALIER_BOITE_RECHAUFFEE } from "./email-ramp";
import type { ReglagesAutopilote } from "./autopilote-inscrit";

/**
 * ─────────────────────────────────────────────────────────────────────
 * ALPHA VEND ALPHA — la configuration du compte MAÎTRE, servie par le serveur.
 *
 * Demande de Zakaria (29/10/2026) : « configure de ton côté ALPHA complètement
 * pour contact@eagleyecorp.fr ». La configuration d'ALPHA en ligne vit dans le
 * NAVIGATEUR : aucune session ne peut l'écrire chez lui. Ce qui peut se faire
 * d'ici, c'est qu'elle arrive toute faite : `/api/autopilote/configuration`
 * la sert au maître, `/autopilote` l'applique quand rien n'est encore réglé.
 *
 * ⚠ SERVEUR SEULEMENT : notre cible (le métier, la zone) n'a rien à faire dans
 * un chunk `_next/static` que n'importe qui télécharge — même règle que
 * `lib/accounts-commercial.ts`. Un test refuse qu'un fichier client l'importe.
 *
 * ⚠ CE QUI N'Y EST PAS, EXPRÈS : la clé Dropcontact, l'adresse de l'agenda et
 * le mot de passe de la boîte. Ce sont des SECRETS à lui ; les écrire ici les
 * publierait dans le dépôt. Ils se collent à l'écran, et ne quittent pas son
 * navigateur (clé, agenda) ni Vercel (mot de passe). Le nom du signataire n'y
 * est pas non plus : il se tape (voir `agencyName` plus bas).
 *
 * Les valeurs sont des DÉCISIONS, pas des mesures : la cible (agences
 * immobilières du Rhône) est celle du film du 29/10 ; aucun envoi réel ne l'a
 * encore validée. Détail et ordre des gestes : `docs/ALPHA-VEND-ALPHA.md`.
 * ─────────────────────────────────────────────────────────────────────
 */

export interface ConfigurationAlphaVendAlpha {
  agencyName: string;
  ville: string;
  profil: ProfilOperateur;
  /** Sans `actif` : lancer reste un geste humain, jamais une configuration. */
  autopilote: Omit<ReglagesAutopilote, "actif">;
  /**
   * Le closing (`closingPret`). Le LIEN n'est pas ici : la route le bâtit sur
   * l'origine de la requête (`/compte` du domaine servi), pour qu'un email ne
   * parte jamais avec l'adresse d'un déploiement de prévisualisation.
   */
  closing: { prix: string };
}

const eur = (n: number) => `${n.toLocaleString("fr-FR")} € HT`;

/**
 * Le prix d'ALPHA tel qu'ALPHA l'écrit à qui le demande. ⚠ DÉRIVÉ des
 * constantes (`lib/offres-publiques.ts`), jamais recopié : une grille écrite
 * dans une prose survit à la décision qui l'a changée — et celle-ci part chez
 * des prospects. Deux formes (20/10/2026) : en ligne gratuit, chez vous payant.
 */
/**
 * L'offre « client fondateur », dite tant qu'il reste des places — et seulement
 * alors (`placesFondateurRestantes`). Dérivée des constantes, jamais recopiée.
 */
function offreFondateur(): string {
  const n = placesFondateurRestantes();
  if (n === 0) return "";
  const o = OFFRE_CLIENT_FONDATEUR;
  return (
    (n === 1 ? " Pour la dernière place de client fondateur : " : ` Pour nos ${n} premiers clients : `) +
    `installation à ${eur(o.installationHT)}, ` +
    `payable seulement après un premier rendez-vous obtenu dans les ${o.garantieJours} jours, ` +
    `en échange du droit de mesurer et de citer le résultat.`
  );
}

export function prixAlphaVendAlpha(): string {
  return (
    "En ligne, ALPHA est gratuit, sans limite de durée : vous créez votre compte et il travaille avec vos propres outils. " +
    `Installé sur votre serveur, avec le travail en continu et les appels : ${eur(PACK_SETUP_HT)} d'installation, ` +
    `puis ${eur(SOCLE_PLATEFORME_HT)} par mois et ${eur(PRIX_SIEGE_HT)} par utilisateur.` +
    offreFondateur()
  );
}

export const CONFIGURATION_ALPHA_VEND_ALPHA: ConfigurationAlphaVendAlpha = {
  /**
   * ⚠ Pas de `closerName` : on ne pose jamais l'identité d'un HUMAIN par
   * configuration (`lib/signature.ts`, gardé par `tests/signature.test.ts`).
   * Sans nom saisi, la signature retombe sur la société — légale, et vraie.
   */
  agencyName: "EAGLEYE CORP",
  ville: "Lyon",
  profil: {
    poste: "dirigeant",
    /**
     * ⚠⚠ VERTICALE DU 20/11/2026 (décision de Zakaria) : les MAÎTRES D'OUVRAGE —
     * les promoteurs immobiliers de logements de la région lyonnaise. Leur perte
     * n'est pas un appel manqué (interdit de la verticale `maitrise-ouvrage`) :
     * ce sont des ACQUÉREURS DÉJÀ RENCONTRÉS que personne n'a rappelés. La phrase
     * ne promet que ce qu'ALPHA fait : relancer avec une raison, poser le rendez-vous.
     * Pourquoi eux plutôt que les PME du BTP : un promoteur vend au public, donc
     * publie un contact sur son site (mesuré le 20/11 : 0 email en ligne sur 4 PME
     * du BTP), et il croule sous des contacts acquéreurs — la règle de l'ICP.
     * Avant : les PME du BTP à équipes terrain (05/11 → 20/11), les agences
     * immobilières du Rhône (29/10 → 05/11).
     */
    metier: "un OS de vente qui relance les acquéreurs déjà rencontrés par vos commerciaux et pose leurs rendez-vous",
    cibleSecteur: "promoteurs immobiliers",
    cibleRole: "dirigeants",
    cibleZone: "Rhône",
  },
  autopilote: {
    /**
     * Promotion immobilière de logements (41.10A) : ceux qui ont des lots à
     * VENDRE, donc des acquéreurs à relancer. « 10 salariés ou plus » écarte les
     * supports de programme (SCCV, 41.10D), qui n'ont ni équipe ni décideur.
     */
    activites: ["41.10A"],
    zone: "69",
    taille: "10-plus",
    enrichissementsParJour: 10,
    // `contact@` est déclarée chaude (20/11/2026, `lib/email-ramp.ts`) : le
    // palier du SERVEUR est de 100/jour. Le pilote écrit au plus un message par
    // passage (toutes les 5 min, 9 h–18 h) : ~100 est aussi ce qu'il PEUT faire.
    envoisParJour: PALIER_BOITE_RECHAUFFEE,
    /**
     * ⚠ NON VÉRIFIÉ avec la boîte : deux serveurs IMAPS d'Amen répondent sur
     * le port 993 (bannière lue le 29/10, sans authentification) —
     * `pop.securemail.pro` et `mail.securemail.pro`. Lequel porte `contact@`
     * ne se sait qu'en s'y connectant : si le journal dit « Réponses non
     * lues », c'est l'autre. Même domaine que le SMTP (`securemail.pro`),
     * seule condition pour que le mot de passe y parte.
     * ⚠ 09/12/2026 : `pop.` refusait à chaque passage (« l'hébergeur refuse la
     * lecture avec ce mot de passe »), depuis au moins le 30/11. Bascule sur
     * `mail.`, en base (`pilote_serveur.reglages`, sur « go IMAP ») et ici.
     */
    imapHost: "mail.securemail.pro",
    canalRdv: "visio",
    dureeRdvMin: 20,
  },
  closing: { prix: prixAlphaVendAlpha() },
};

