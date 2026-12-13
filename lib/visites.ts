/**
 * ─────────────────────────────────────────────────────────────────────
 * COMPTER LES VISITES — un nombre par jour, par étape, par source. Rien d'autre.
 *
 * Décidé le 13/12/2026 (« go compter les visites »). Jusque-là le serveur ne
 * savait RIEN des visiteurs : 4 comptes hors les nôtres, aucun depuis le
 * 13/10, et aucun moyen de dire si personne ne vient, si les gens viennent
 * et repartent, ou à quelle étape ils repartent. Trois diagnostics opposés,
 * un seul chiffre (zéro compte) — on travaillait à l'aveugle.
 *
 * ── CE QUI EST COMPTÉ ──
 * Une étape du parcours d'un NOUVEAU venu (`ETAPES`), une fois par onglet,
 * et la SOURCE réduite à une catégorie (`SOURCES`). Le serveur incrémente un
 * compteur `(jour, étape, source)` ; c'est tout ce qui existe en base.
 *
 * ── CE QUI NE L'EST JAMAIS, ET C'EST CE QUI REND LA MESURE ACCEPTABLE ──
 * · ni adresse IP, ni navigateur, ni cookie, ni identifiant — le budget
 *   anti-gonflage lit l'IP en MÉMOIRE (`lib/limiteur.ts`) et l'oublie ;
 * · ni l'adresse de la page d'où l'on vient — seulement « linkedin »,
 *   « google », « autre » ou « direct » ;
 * · ni ce que la personne fait de ses fiches : « elle a importé des
 *   entreprises » se compte, QUOI et COMBIEN non. Le CRM reste dans son
 *   navigateur — la promesse de souveraineté tient.
 * · « Ne pas me suivre » (DNT, GPC) du navigateur est respecté : on ne
 *   compte pas.
 * C'est le périmètre de la mesure d'audience exemptée de consentement
 * (CNIL, lignes directrices traceurs) : finalité unique, données agrégées,
 * aucun recoupement. Pas de bandeau à ajouter — et rien ne justifierait d'en
 * imposer un pour un compteur.
 *
 * ── CE QUE ÇA NE DIT PAS ──
 * · Un onglet n'est pas une personne : la même personne revient demain,
 *   elle compte deux fois. Ce sont des VISITES, et l'écran le dit.
 * · Nos propres passages comptent aussi (la vitrine n'a pas de compte) :
 *   à faible volume, quelques unités sont à nous.
 * · Un robot qui exécute le JavaScript compte. Un robot qui ne fait que lire
 *   la page, non (le compteur part du navigateur).
 * ─────────────────────────────────────────────────────────────────────
 */

/** Les étapes, dans l'ordre du parcours. L'ordre EST le parcours. */
export const ETAPES = ["vitrine", "essai", "site-lu", "trouver", "import"] as const;
export type Etape = (typeof ETAPES)[number];

export const LIBELLE_ETAPE: Record<Etape, string> = {
  vitrine: "Arrivés sur la vitrine",
  essai: "Ouvert « Donne ton site »",
  "site-lu": "Site lu par Alpha",
  trouver: "Ouvert « Trouver des clients »",
  import: "Importé des entreprises",
};

export const SOURCES = ["linkedin", "google", "autre", "direct"] as const;
export type SourceVisite = (typeof SOURCES)[number];

/** Visites comptées par heure et par connexion, au-delà on ignore (sans erreur). */
export const VISITES_PAR_CONNEXION = 60;

/**
 * La source, réduite à une catégorie. On lit l'HÔTE de la page précédente et
 * on le jette : l'adresse complète peut porter un identifiant (un lien de
 * messagerie, un paramètre de campagne nominatif).
 * ⚠ Un passage d'une page à l'autre DE NOTRE SITE n'est pas une source : il
 * redeviendrait « autre » et gonflerait la colonne — c'est `direct`.
 */
export function sourceDe(referrer: string, notreHote: string): SourceVisite {
  let hote = "";
  try {
    hote = new URL(referrer).hostname.toLowerCase();
  } catch {
    return "direct";
  }
  if (!hote || hote === notreHote.toLowerCase()) return "direct";
  if (hote === "lnkd.in" || hote === "linkedin.com" || hote.endsWith(".linkedin.com")) return "linkedin";
  if (/(^|\.)google\.[a-z.]+$/.test(hote)) return "google";
  return "autre";
}

/**
 * Ce qu'on accepte de recevoir : EXACTEMENT `{ e, s }`, deux valeurs prises
 * dans les listes. Un champ de plus fait refuser le tout — sinon un client
 * modifié pourrait faire porter quelque chose au compteur, et la promesse
 * « rien d'autre n'est reçu » ne serait qu'une intention.
 */
export function lireVisite(corps: unknown): { e: Etape; s: SourceVisite } | null {
  if (!corps || typeof corps !== "object" || Array.isArray(corps)) return null;
  const cles = Object.keys(corps);
  if (cles.length !== 2 || !cles.includes("e") || !cles.includes("s")) return null;
  const { e, s } = corps as { e: unknown; s: unknown };
  if (!ETAPES.includes(e as Etape) || !SOURCES.includes(s as SourceVisite)) return null;
  return { e: e as Etape, s: s as SourceVisite };
}

/** Une ligne de la base : le compteur d'un jour. */
export interface LigneVisite {
  jour: string;
  etape: string;
  source: string;
  n: number;
}

export interface Entonnoir {
  /** `null` = on n'a pas pu lire, jamais « personne ». */
  jours: number;
  parEtape: { etape: Etape; libelle: string; total: number; parSource: Record<SourceVisite, number> }[];
}

/**
 * Agrège les lignes des `jours` derniers jours en un parcours compté. Les lignes
 * inconnues (étape retirée un jour) sont ignorées, jamais renommées.
 */
export function entonnoirVisites(lignes: LigneVisite[], jours: number, aujourdhui: string): Entonnoir {
  const debut = decalerJour(aujourdhui, -(jours - 1));
  const parEtape = ETAPES.map((etape) => {
    const parSource = Object.fromEntries(SOURCES.map((s) => [s, 0])) as Record<SourceVisite, number>;
    for (const l of lignes) {
      if (l.etape !== etape || l.jour < debut || l.jour > aujourdhui) continue;
      if (!SOURCES.includes(l.source as SourceVisite)) continue;
      parSource[l.source as SourceVisite] += Math.max(0, Math.floor(Number(l.n) || 0));
    }
    const total = SOURCES.reduce((t, s) => t + parSource[s], 0);
    return { etape, libelle: LIBELLE_ETAPE[etape], total, parSource };
  });
  return { jours, parEtape };
}

/** AAAA-MM-JJ décalé de `n` jours (calendrier, sans fuseau). */
export function decalerJour(jour: string, n: number): string {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Le jour, heure de Paris — la journée d'un visiteur français. */
export function jourParis(t: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(t);
}

/**
 * Le traitement d'une visite, séparé de la route pour être testé en entier.
 * Renvoie ce qui a été fait — la route répond 204 dans TOUS les cas : un
 * compteur ne dit rien de lui-même à qui l'appelle.
 */
export async function traiterVisite(args: {
  corps: unknown;
  origine: string | null;
  hote: string | null;
  depasse: () => boolean;
  compter: (e: Etape, s: SourceVisite) => Promise<void>;
}): Promise<"compte" | "refuse" | "hors-budget" | "autre-origine" | "panne"> {
  // Un appel d'un autre site (script tiers qui gonfle) ne compte pas.
  if (args.origine) {
    let hoteOrigine = "";
    try {
      hoteOrigine = new URL(args.origine).host;
    } catch {
      return "autre-origine";
    }
    if (!args.hote || hoteOrigine !== args.hote) return "autre-origine";
  }
  const v = lireVisite(args.corps);
  if (!v) return "refuse";
  if (args.depasse()) return "hors-budget";
  try {
    await args.compter(v.e, v.s);
    return "compte";
  } catch {
    return "panne";
  }
}

export interface VisitesLues {
  /** Les 7 et 30 derniers jours. `null` dans `lireVisites` = pas pu lire. */
  sept: Entonnoir;
  trente: Entonnoir;
}

/**
 * Lit les compteurs pour `/adoption`. `null` si la base ne répond pas ou si
 * la migration 021 n'est pas posée — jamais un parcours à zéro, qui se
 * lirait « personne n'est venu ».
 */
export async function lireVisites(
  rpc: ((nom: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>) | null,
  maintenant: Date
): Promise<VisitesLues | null> {
  if (!rpc) return null;
  try {
    const { data, error } = await rpc("visites_recentes", { jours: 30 });
    if (error || !Array.isArray(data)) return null;
    const lignes = (data as Record<string, unknown>[]).map((l) => ({
      jour: String(l.jour ?? ""),
      etape: String(l.etape ?? ""),
      source: String(l.source ?? ""),
      n: Number(l.n ?? 0),
    }));
    const auj = jourParis(maintenant);
    return { sept: entonnoirVisites(lignes, 7, auj), trente: entonnoirVisites(lignes, 30, auj) };
  } catch {
    return null;
  }
}
