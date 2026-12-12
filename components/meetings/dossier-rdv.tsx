"use client";

import { useMemo, useState } from "react";
import { Copy, FileText } from "lucide-react";
import type { Meeting, Prospect } from "@/lib/types";
import { dossierRdv, texteDossier } from "@/lib/dossier-rdv";

/**
 * Le dossier du rendez-vous, sous la carte du RDV (`lib/dossier-rdv.ts`).
 * Replié par défaut : on l'ouvre juste avant l'appel, et ALPHA LIVE (en haut
 * de l'écran) prend le relais pendant.
 */
export function DossierRdvPanel({ meeting, prospect }: { meeting: Meeting; prospect: Prospect }) {
  const texte = useMemo(() => texteDossier(dossierRdv(meeting, prospect)), [meeting, prospect]);
  const [copie, setCopie] = useState(false);
  return (
    <details className="panel w-full basis-full rounded-lg p-3">
      <summary className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-bronze-300">
        <FileText size={14} /> Le dossier du rendez-vous : tout ce qu&apos;ALPHA sait avant l&apos;appel
      </summary>
      <pre className="mt-3 whitespace-pre-wrap text-[12.5px] leading-relaxed text-paper">{texte}</pre>
      <button
        type="button"
        className="btn-ghost mt-2 px-2.5 text-[12px]"
        onClick={() => {
          void navigator.clipboard?.writeText(texte).then(() => setCopie(true));
        }}
      >
        <Copy size={13} /> {copie ? "Copié" : "Copier le dossier"}
      </button>
    </details>
  );
}
