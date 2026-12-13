"use client";

import { useState } from "react";
import { SOURCES, type VisitesLues } from "@/lib/visites";
import { cn } from "@/lib/utils";

/**
 * Le parcours des nouveaux venus — `lib/visites.ts` compte, ce composant pose.
 * ⚠ `null` se dit (« pas lu »), il ne devient jamais une rangée de zéros.
 * ⚠ Jamais un taux nu : « 12 sur 40 ».
 */
const LIBELLE_SOURCE: Record<(typeof SOURCES)[number], string> = {
  linkedin: "LinkedIn",
  google: "Google",
  autre: "Autre site",
  direct: "Direct",
};

export function EntonnoirVisites({ visites }: { visites: VisitesLues | null | undefined }) {
  const [periode, setPeriode] = useState<"sept" | "trente">("sept");
  if (!visites) {
    return (
      <section className="card p-4">
        <h2 className="font-display text-lg font-bold text-paper">Visites</h2>
        <p className="mt-2 text-sm text-paper/60">
          Pas lues : la base ne répond pas, ou la migration 021 (visites) n&apos;est pas posée. Ce n&apos;est pas
          « personne n&apos;est venu ».
        </p>
      </section>
    );
  }
  const e = visites[periode];
  const premier = e.parEtape[0]?.total ?? 0;
  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold text-paper">Visites — le parcours d&apos;un nouveau venu</h2>
        <div className="flex gap-1">
          {(["sept", "trente"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriode(p)}
              className={cn("btn-ghost px-3 py-1 text-xs", periode === p && "border-bronze-400 text-bronze-400")}
            >
              {p === "sept" ? "7 jours" : "30 jours"}
            </button>
          ))}
        </div>
      </div>
      <ol className="mt-3 space-y-2">
        {e.parEtape.map((l, i) => (
          <li key={l.etape} className="panel p-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm text-paper">{l.libelle}</span>
              <span className="font-display text-2xl font-bold tabular-nums text-paper">{l.total}</span>
            </div>
            {i > 0 && premier > 0 && (
              <p className="mt-0.5 text-[11px] text-paper/50">{l.total} sur {premier} arrivés sur la vitrine</p>
            )}
            <p className="mt-1 text-[11px] text-paper/50">
              {SOURCES.map((s) => `${LIBELLE_SOURCE[s]} ${l.parSource[s]}`).join(" · ")}
            </p>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[11px] leading-relaxed text-paper/50">
        Des visites, pas des personnes : un onglet compte une fois, la même personne revenue demain compte deux fois.
        Nos propres passages comptent aussi. On peut arriver directement sur « Trouver des clients » sans passer par la
        vitrine : une étape peut dépasser la précédente. Aucune adresse IP, aucun cookie, rien de ce qui est tapé.
      </p>
    </section>
  );
}
