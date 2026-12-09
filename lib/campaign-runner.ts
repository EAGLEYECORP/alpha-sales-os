import type { Prospect } from "./types";
import { cadenceFor, cibleDepuisProspect, preuveProfessionnelle, REFUS_SANS_PREUVE_PRO } from "./call-cadence";
import { attemptsFromEvents } from "./master-rappel";
import { vitalSigns } from "./vital-signs";
import { deepDive, briefForScript } from "./deep-dive";
import { buildArgumentaire } from "./argumentaire";
import { callAllowedNow, outboundComplianceGate, toE164, DO_NOT_CALL_TAG, type CallMode } from "./voice-script";
import { CALL_DAILY_SAFE } from "./daily-plan";
import { vecuAppels } from "./paliers-campagne";
import type { EagleyeOffer } from "./offer-match";
import { exclusionPublique } from "./signaux-publics";

/**
 * ─────────────────────────────────────────────────────────────────────
 * ORCHESTRATEUR DE CAMPAGNE — le volume, sans perdre la personnalisation.
 *
 * C'est ici que « 1 000 prospects » devient une file d'appels réelle. Le
 * module ne passe AUCUN appel : il décide QUI appeler, DANS QUEL ORDRE,
 * et surtout qui NE PAS appeler. L'exécution reste à la route /api/voice/call.
 *
 * Toutes les portes existantes sont réutilisées, jamais recodées :
 *   · droit d'opposition + cible professionnelle → outboundComplianceGate
 *   · fenêtre horaire → callAllowedNow
 *   · cadence 1er appel + 3 rappels sur 2 jours → cadenceFor
 *   · saturation → vitalSigns
 *   · numéro valide → toE164
 *
 * Chaque appel part avec SON script, dérivé du deep-dive de SA fiche. Un
 * script générique envoyé à 1 000 personnes ne convertit pas — c'est la
 * seule chose qui nous distingue vraiment du marché.
 *
 * ⚠ LE PLAFOND QUOTIDIEN N'EST PLUS CELUI D'UN HUMAIN.
 *
 * Il prenait `CALL_DAILY_SAFE` (30) en défaut — une constante définie dans
 * `lib/daily-plan.ts` avec sa raison écrite à côté : « au-delà, la qualité de
 * conversation décroche ». C'est une contrainte de FATIGUE, celle d'un closer
 * qui enchaîne. Un agent vocal ne fatigue pas au 31e appel, et rien dans l'app
 * ne passait jamais autre chose : l'autopilote tournait en permanence au
 * rythme d'un humain.
 *
 * Ce qui borne réellement la machine n'est pas sa fatigue, c'est la nôtre :
 * Alpha Voice passe la main dès qu'on décroche, donc chaque décroché devient
 * le travail d'un humain. Le plafond se DÉRIVE de la capacité de closing —
 * voir `lib/capacite-appels.ts`. Le défaut reste le plafond humain, parce
 * qu'une machine qui accélère sans qu'on l'ait décidé est pire qu'une machine
 * lente.
 * ─────────────────────────────────────────────────────────────────────
 */

export type SkipReason =
  | "opposition"
  | "sature"
  | "cadence-attente"
  | "cadence-epuisee"
  | "a-repondu"
  | "numero-invalide"
  | "hors-icp"
  | "plafond-atteint"
  | "palier-atteint"
  | "conformite"
  | "annonce-legale";

export interface CallTask {
  prospectId: string;
  company: string;
  /** Numéro composable (E.164). */
  phone: string;
  /** Rang dans la file — 1 = à appeler en premier. */
  rank: number;
  /** Rappel n°X sur 5, ou 0 pour le premier appel. */
  recallIndex: number;
  /** Score de priorité (readiness + chaleur du deep-dive). */
  priority: number;
  /** Le brief personnalisé injecté dans le script vocal. */
  brief: string;
  /** L'objectif unique de CET appel. */
  objective: string;
  /** Compte au nom duquel on appelle. */
  accountId: string;
  /**
   * ── L'OFFRE REPRÉSENTÉE, ET LE MAILLON QUI LA LAISSAIT TOMBER ──
   *
   * `deepDive` la calcule déjà, contrainte aux offres autorisées du compte, et
   * `briefForScript` l'écrit en toutes lettres dans le brief. Mais la tâche
   * d'appel ne transportait que le brief : le script vocal, lui, annonçait
   * « un audit de leur accueil téléphonique » en dur, c'est-à-dire l'angle voix,
   * quel que soit le routage.
   *
   * Un prospect routé vers la visibilité partait donc avec un RÔLE « voix » et
   * un DOSSIER visibilité dans le même prompt. Le champ existe pour que
   * l'offre arrive jusqu'à l'agent, et pas seulement jusqu'à la prose.
   */
  offre: EagleyeOffer;
  /** Ce qu'il faut absolument récolter pendant l'appel. */
  mustCapture: string[];
}

export interface SkippedCall {
  prospectId: string;
  company: string;
  reason: SkipReason;
  detail: string;
}

export interface CampaignRun {
  /** La file d'appels, prête à exécuter. */
  queue: CallTask[];
  /** Ce qui a été écarté, avec la raison — la transparence évite les surprises. */
  skipped: SkippedCall[];
  /** La fenêtre horaire est-elle ouverte ? */
  windowOpen: boolean;
  windowWhy: string;
  /** Plafond quotidien appliqué. */
  dailyCap: number;
  /** Appels déjà passés aujourd'hui (comptés depuis la timeline). */
  alreadyToday: number;
  /** Plafond de palier appliqué, `null` si aucun. */
  plafondPalier: number | null;
  /** Appels composés depuis le début, tous jours confondus. */
  composesTotal: number;
  summary: string;
}

export interface RunOptions {
  now?: Date;
  accountId?: string;
  mode?: CallMode;
  /** Plafond quotidien — défaut : le seuil au-delà duquel la qualité décroche. */
  dailyCap?: number;
  /**
   * Plafond CUMULÉ d'appels composés imposé par le palier de campagne
   * (`lib/paliers-campagne.ts`). Absent/`null` = pas de bornage par palier.
   *
   * ⚠ DEUX PLAFONDS DISTINCTS, ET NE JAMAIS LES CONFONDRE. `dailyCap` est une
   * contrainte de FATIGUE, remise à zéro chaque matin. Celui-ci est une
   * contrainte d'APPRENTISSAGE : on ne monte pas à 1 000 appels avant d'avoir
   * mesuré sur 100 ce que 1 000 vont produire. Il ne se remet jamais à zéro —
   * il se lève en validant le palier, à la main.
   *
   * Ce dépôt a déjà payé une constante qui voulait dire deux choses
   * (`CALL_DAILY_SAFE`, plafond machine ET plafond humain). Deux noms.
   */
  plafondPalier?: number | null;
  /** Forcer hors fenêtre horaire (démo calée un samedi, ça arrive). */
  forceWindow?: boolean;
  /**
   * Historique de conversation par prospect (transcriptions des appels
   * précédents, via conversationContext()). Injecté dans le brief : c'est ce
   * qui rend le contexte CUMULATIF d'un appel à l'autre.
   */
  historyByProspect?: Record<string, string>;
}

const isSameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** Appels déjà passés aujourd'hui, tous prospects confondus. */
export function callsMadeToday(prospects: Prospect[], now: Date): number {
  let n = 0;
  for (const p of prospects) {
    for (const e of p.events ?? []) {
      if (e.kind === "appel" && isSameDay(new Date(e.date), now)) n += 1;
    }
  }
  return n;
}

/**
 * Construit la file d'appels d'une campagne.
 *
 * L'ordre est : ce qui est le plus près de signer d'abord. Un rappel dû sur
 * un prospect chaud passe avant un premier appel sur un prospect froid —
 * la campagne sert à CLOSER, pas à épuiser un fichier.
 */
export function buildCampaignRun(prospects: Prospect[], opts: RunOptions = {}): CampaignRun {
  const now = opts.now ?? new Date();
  const accountId = opts.accountId ?? "eagleye";
  const mode: CallMode = opts.mode ?? "prospection-b2b";
  const dailyCap = opts.dailyCap ?? CALL_DAILY_SAFE;

  const window = callAllowedNow(now);
  const windowOpen = window.allowed || opts.forceWindow === true;

  const alreadyToday = callsMadeToday(prospects, now);

  /**
   * ── LE PLAFOND DE PALIER ──
   *
   * Il se compte sur TOUT l'historique, pas sur la journée : « 10 appels pour
   * vérifier que la chaîne marche » ne veut rien dire si c'est 10 par jour.
   * Le comptage passe par `vecuAppels`, la même lecture que celle qui alimente
   * l'écran des paliers — deux comptages du même événement finiraient par
   * afficher deux nombres différents pour la même question.
   */
  const composesTotal = vecuAppels(prospects).composes;
  const plafondPalier = opts.plafondPalier ?? null;
  const resteAvantPalier = plafondPalier === null ? Infinity : Math.max(0, plafondPalier - composesTotal);

  let budget = Math.max(0, dailyCap - alreadyToday);

  const queue: CallTask[] = [];
  const skipped: SkippedCall[] = [];
  const push = (p: Prospect, reason: SkipReason, detail: string) =>
    skipped.push({ prospectId: p.id, company: p.company, reason, detail });

  // ── 1. Filtrage : on écarte AVANT de trier, pour ne pas classer du vide ──
  interface Candidate { p: Prospect; priority: number; recallIndex: number; brief: string; objective: string; mustCapture: string[]; phone: string; offre: EagleyeOffer }
  const candidates: Candidate[] = [];

  for (const p of prospects) {
    if (p.stage === "signe" || p.stage === "perdu") continue;

    // Une société en liquidation, radiée ou dissoute ne se démarche pas — ni
    // à la main ni par le robot. Même source que la file humaine
    // (`exclusionPublique`), sinon l'une des deux composerait le numéro.
    const exclue = exclusionPublique(p);
    if (exclue) {
      push(p, "annonce-legale", exclue.libelle);
      continue;
    }

    // Droit d'opposition + cible professionnelle : porte dure, non contournable.
    const optedOut = (p.tags ?? []).includes(DO_NOT_CALL_TAG);
    // ⚠ `isProfessional` se PROUVE (SIREN ou consentement), il ne s'écrit plus
    // en dur : loi n° 2025-594, voir `preuveProfessionnelle`.
    const pro = preuveProfessionnelle(p) !== null;
    const gate = outboundComplianceGate({ mode, isProfessional: pro, optedOut, now });
    if (!gate.ok) {
      push(p, optedOut ? "opposition" : "conformite", optedOut ? gate.blockers.join(" ") : REFUS_SANS_PREUVE_PRO);
      continue;
    }

    const phone = toE164(p.phone ?? "");
    if (!phone) {
      push(p, "numero-invalide", p.phone ? `Numéro inexploitable : « ${p.phone} »` : "Aucun numéro sur la fiche.");
      continue;
    }

    /**
     * Cadence : c'est elle qui dit si un appel est dû MAINTENANT.
     *
     * ⚠ La CIBLE est passée, pas seulement les tentatives. Sans elle, le
     * plafond légal ne s'applique jamais : `plafondRappels` ne peut pas savoir
     * si le prospect est une entreprise inscrite (SIREN) ou un artisan en nom
     * propre sur son mobile. Le runner appelait sans cible, donc la cadence
     * longue partait sur tout le monde.
     *
     * Le SIREN se lit dans les notes : c'est là que l'import terrain l'écrit
     * après croisement avec le registre.
     */
    const cadence = cadenceFor(attemptsFromEvents(p), now, cibleDepuisProspect(p));
    if (cadence.state === "repondu-passer-humain") {
      push(p, "a-repondu", "Il a répondu — Alpha Voice s'arrête, la main est au closer.");
      continue;
    }
    if (cadence.state === "stop-definitif") {
      push(p, "opposition", cadence.reason);
      continue;
    }
    if (cadence.state === "epuisee") {
      push(p, "cadence-epuisee", cadence.reason);
      continue;
    }
    if (!cadence.callNow) {
      push(p, "cadence-attente", cadence.reason);
      continue;
    }

    // Saturation : un prospect saturé qu'on rappelle est un prospect brûlé.
    const signs = vitalSigns(p, now);
    if (signs.fatigueLevel === "sature") {
      push(p, "sature", `${signs.unansweredTouches} relances sans réponse — ${signs.bestWindow.why}`);
      continue;
    }

    // Deep-dive : le script de CET appel, et la valeur de la fiche.
    const dive = deepDive(p, accountId);
    if (dive.fit === "hors-icp") {
      push(p, "hors-icp", `Fiche trop pauvre (${dive.score}/100) — à compléter avant d'appeler.`);
      continue;
    }

    const argu = buildArgumentaire(p, accountId);
    const brief = [
      briefForScript(dive, p, opts.historyByProspect?.[p.id]),
      "",
      "Questions qui font constater (poser, puis SE TAIRE) :",
      ...argu.questions.map((q) => `- ${q}`),
    ].join("\n");

    // La priorité mêle l'imminence du closing et la qualité de la fiche.
    const priority = Math.round(signs.readiness * 0.6 + dive.score * 0.4);

    candidates.push({
      p,
      priority,
      recallIndex: cadence.recallsUsed,
      brief,
      // L'offre vient du MÊME `deepDive` que le brief : une seule décision,
      // pas deux qui peuvent diverger.
      offre: dive.offer,
      objective: dive.objective,
      mustCapture: dive.gaps.slice(0, 4),
      phone,
    });
  }

  // ── 2. Tri : le plus près de signer d'abord ──
  candidates.sort((a, b) => b.priority - a.priority);

  // ── 3. Plafonds : la qualité de conversation avant le volume, et la mesure
  //       avant l'échelle. Le palier est testé EN PREMIER : c'est le plus
  //       coûteux à franchir par erreur — un palier sauté brûle des fiches
  //       qu'on ne récupère pas, un plafond quotidien dépassé coûte une
  //       journée de qualité.
  let poseAujourdhui = 0;
  for (const c of candidates) {
    if (poseAujourdhui >= resteAvantPalier) {
      push(
        c.p,
        "palier-atteint",
        `Palier de ${plafondPalier} appels atteint (${composesTotal} composés). On mesure ce qui est déjà sorti ` +
          `avant de monter : un palier sauté brûle des fiches qu'aucun rappel ne récupère.`
      );
      continue;
    }
    if (budget <= 0) {
      push(c.p, "plafond-atteint", `Plafond de ${dailyCap} appels/jour atteint — au-delà, la qualité de conversation décroche.`);
      continue;
    }
    queue.push({
      prospectId: c.p.id,
      company: c.p.company,
      phone: c.phone,
      rank: queue.length + 1,
      recallIndex: c.recallIndex,
      priority: c.priority,
      brief: c.brief,
      objective: c.objective,
      accountId,
      // La même offre que celle écrite dans le brief — une seule décision,
      // prise par `deepDive`, portée jusqu'au script.
      offre: c.offre,
      mustCapture: c.mustCapture,
    });
    budget -= 1;
    poseAujourdhui += 1;
  }

  const summary = !windowOpen
    ? `File prête (${queue.length} appels) mais la fenêtre est fermée : ${window.why}`
    : queue.length === 0
      ? `Aucun appel à passer maintenant. ${skipped.length} fiche(s) écartée(s) — voir les raisons.`
      : `${queue.length} appel(s) à passer${alreadyToday > 0 ? ` (${alreadyToday} déjà passés aujourd'hui)` : ""}. ` +
        `${skipped.length} écartée(s).`;

  return { queue, skipped, windowOpen, windowWhy: window.why, dailyCap, alreadyToday, plafondPalier, composesTotal, summary };
}

/** Répartition des écarts par raison — pour comprendre ce qui bloque le volume. */
export function skipBreakdown(run: CampaignRun): { reason: SkipReason; count: number }[] {
  const m = new Map<SkipReason, number>();
  for (const s of run.skipped) m.set(s.reason, (m.get(s.reason) ?? 0) + 1);
  return [...m.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);
}

export const SKIP_LABELS: Record<SkipReason, string> = {
  opposition: "Droit d'opposition — ne jamais rappeler",
  sature: "Saturé — laisser respirer",
  "cadence-attente": "Rappel pas encore dû",
  // « 5 rappels » ici jusqu'au 22/10/2026 : la cadence en fait 3 depuis
  // septembre (`RAPPELS_OFFSETS_H`). Le nombre ne s'écrit plus — il périmerait.
  "cadence-epuisee": "Rappels épuisés — changer de canal",
  "a-repondu": "A répondu — la main est au closer",
  "numero-invalide": "Numéro absent ou inexploitable",
  "hors-icp": "Fiche trop pauvre — à compléter",
  "plafond-atteint": "Plafond quotidien atteint",
  "palier-atteint": "Palier de campagne atteint — mesurer avant de monter",
  conformite: "Bloqué par la conformité",
  "annonce-legale": "Annonce légale — procédure collective, radiation ou dissolution",
};
