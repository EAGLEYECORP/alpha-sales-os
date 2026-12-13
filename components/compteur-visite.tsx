"use client";

import { useEffect } from "react";
import { sourceDe, type Etape } from "@/lib/visites";

/**
 * ─────────────────────────────────────────────────────────────────────
 * Compte une étape du parcours d'un nouveau venu — UNE fois par onglet.
 * Voir `lib/visites.ts` pour ce qui est compté et ce qui ne l'est jamais.
 *
 * · « Ne pas me suivre » (DNT, GPC) : on ne compte pas.
 * · La source est lue sur la page d'ARRIVÉE et gardée pour l'onglet : sur
 *   `/bienvenue`, la page précédente est la vitrine — sans ça, toute étape
 *   après la première serait « direct » et le parcours ne dirait plus d'où
 *   viennent ceux qui vont loin.
 * · `sessionStorage` peut manquer (navigation privée stricte) : on compte
 *   quand même, au pire deux fois. Une erreur de compteur ne casse rien.
 * ─────────────────────────────────────────────────────────────────────
 */
const CLE_SOURCE = "alpha-visite-source";

function neSuitPas(): boolean {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  return n.doNotTrack === "1" || n.globalPrivacyControl === true;
}

function lireSession(cle: string): string | null {
  try {
    return sessionStorage.getItem(cle);
  } catch {
    return null;
  }
}

function ecrireSession(cle: string, valeur: string): void {
  try {
    sessionStorage.setItem(cle, valeur);
  } catch {
    /* rien : le compteur n'est pas une fonction du produit */
  }
}

export function compterVisite(etape: Etape): void {
  if (typeof window === "undefined" || neSuitPas()) return;
  const deja = `alpha-visite-${etape}`;
  if (lireSession(deja)) return;
  let source = lireSession(CLE_SOURCE);
  if (!source) {
    source = sourceDe(document.referrer, window.location.hostname);
    ecrireSession(CLE_SOURCE, source);
  }
  ecrireSession(deja, "1");
  try {
    void fetch("/api/visite", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ e: etape, s: source }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* idem */
  }
}

/** Monte-le sur une page : elle compte son étape à l'ouverture. */
export function CompteurVisite({ etape }: { etape: Etape }) {
  useEffect(() => compterVisite(etape), [etape]);
  return null;
}
