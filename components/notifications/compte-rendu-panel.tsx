"use client";

import { useMemo, useState } from "react";
import { ClipboardCopy, Mail } from "lucide-react";
import { useAlpha } from "@/lib/store";
import type { EntreeJournal } from "@/lib/autopilote-inscrit";
import { compteRendu, texteCompteRendu } from "@/lib/compte-rendu-client";

/**
 * Le compte rendu de la semaine, prêt à envoyer au client
 * (`lib/compte-rendu-client.ts`). On le COPIE ou on l'ouvre dans sa messagerie :
 * le faire partir par `/api/send` le ferait passer pour un message de
 * prospection (fenêtre de recontact, palier), ce qu'il n'est pas.
 */
export function CompteRenduPanel() {
  const prospects = useAlpha((s) => s.prospects);
  const journal = useAlpha((s) => s.settings.autopilote?.etat?.journal) as EntreeJournal[] | undefined;
  const [signe, setSigne] = useState("");
  const [copie, setCopie] = useState(false);
  const texte = useMemo(() => texteCompteRendu(compteRendu(prospects, journal ?? [], new Date()), signe), [prospects, journal, signe]);

  const copier = async () => {
    try {
      await navigator.clipboard.writeText(texte);
      setCopie(true);
      setTimeout(() => setCopie(false), 2000);
    } catch {
      setCopie(false);
    }
  };

  return (
    <section className="card space-y-3 p-5">
      <h2 className="font-display text-lg font-semibold text-paper">Le compte rendu de la semaine, pour le client</h2>
      <p className="text-[13px] text-paper-dim">Ce qui a été fait en son nom ces 7 derniers jours, compté dans son ALPHA. Copie-le ou ouvre-le dans ta messagerie.</p>
      <label className="block text-[12px] text-paper-dim">
        Signé par
        <input className="input mt-1 w-full" value={signe} onChange={(e) => setSigne(e.target.value)} placeholder="Ton nom, ta société" />
      </label>
      <pre className="panel whitespace-pre-wrap rounded-lg p-3 text-[13px] leading-relaxed text-paper">{texte}</pre>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-bronze inline-flex items-center gap-1.5 px-3 py-2 text-[13px]" onClick={() => void copier()}>
          <ClipboardCopy size={14} /> {copie ? "Copié" : "Copier"}
        </button>
        <a
          className="btn-ghost inline-flex items-center gap-1.5 px-3 py-2 text-[13px]"
          href={`mailto:?subject=${encodeURIComponent("Votre prospection — compte rendu de la semaine")}&body=${encodeURIComponent(texte)}`}
        >
          <Mail size={14} /> Ouvrir dans ma messagerie
        </a>
      </div>
    </section>
  );
}
