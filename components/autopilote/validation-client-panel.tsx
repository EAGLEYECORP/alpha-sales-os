"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { useAlpha } from "@/lib/store";
import { useExpediteurInscrit } from "@/lib/use-expediteur";
import { expediteurDuPilote, type ReglagesAutopilote } from "@/lib/autopilote-inscrit";
import {
  CANAUX_ACCORD,
  etatAccord,
  gabaritEmail,
  phraseAccord,
  texteScript,
  poserAccord,
  type AccordClient,
  type AccordsClient,
  type CanalAccord,
  type EtatAccord,
} from "@/lib/validation-client";
import { cn } from "@/lib/utils";
import type { VerticalPlaybook } from "@/lib/playbook";
import { REGLAGES_AUTOPILOTE_DEFAUT, ETAT_AUTOPILOTE_VIDE } from "@/lib/autopilote-inscrit";

/**
 * L'accord du client, sur le texte EXACT qui partira en son nom
 * (`lib/validation-client.ts`). Monté sur `/autopilote` (le modèle d'email) et
 * sur `/appels` (le script). Tant que l'accord manque ou a été périmé par une
 * modification, le pilote n'écrit à personne — il le dit dans ses attentes.
 */
export function CarteAccord({
  titre,
  quoi,
  texte,
  accord,
  enregistrer,
}: {
  titre: string;
  quoi: "le modèle d'email" | "le script d'appel";
  texte: string;
  accord: AccordClient | undefined;
  enregistrer: (a: AccordClient) => void;
}) {
  const etat: EtatAccord = etatAccord(accord, texte);
  const [par, setPar] = useState("");
  const [canal, setCanal] = useState<CanalAccord>("email");
  const [erreur, setErreur] = useState<string | null>(null);

  const valider = () => {
    const r = poserAccord(texte, par, canal, new Date());
    if ("refus" in r) return setErreur(r.refus);
    setErreur(null);
    enregistrer(r);
    setPar("");
  };

  return (
    <section className={cn("card space-y-3 p-5", etat !== "valide" && "ring-1 ring-signal-amber/60")}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-lg font-semibold text-paper">{titre}</h2>
        <p className={cn("flex items-center gap-1.5 text-[13px]", etat === "valide" ? "text-signal-green" : "text-signal-amber")}>
          {etat === "valide" ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
          {phraseAccord(etat, quoi, accord)}
        </p>
      </div>
      <p className="text-[13px] text-paper-dim">
        Relis ce texte tel qu&apos;il partira. Rien ne part sans validation, et si le texte change, la validation tombe. Si tu
        opères le compte d&apos;un client, c&apos;est lui qui valide : envoie-lui ce texte.
      </p>
      <pre className="panel whitespace-pre-wrap rounded-lg p-3 text-[13px] leading-relaxed text-paper">{texte}</pre>
      {etat !== "valide" && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-[12rem] flex-1 text-[12px] text-paper-dim">
            Qui valide (toi, ou ton client)
            <input className="input mt-1 w-full" value={par} onChange={(e) => setPar(e.target.value)} placeholder="Prénom Nom" />
          </label>
          <label className="text-[12px] text-paper-dim">
            Comment
            <select className="input mt-1" value={canal} onChange={(e) => setCanal(e.target.value as CanalAccord)}>
              {CANAUX_ACCORD.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <button className="btn-bronze px-3 py-2 text-[13px]" onClick={valider}>
            Valider ce texte
          </button>
        </div>
      )}
      {erreur && <p className="text-[12px] text-signal-red">{erreur}</p>}
    </section>
  );
}

/** Le modèle d'email du pilote, pour un compte client. */
export function AccordEmailPilote({ reglages, regler }: { reglages: ReglagesAutopilote; regler: (p: Partial<ReglagesAutopilote>) => void }) {
  const settings = useAlpha((s) => s.settings);
  const inscrit = expediteurDuPilote({
    inscrit: useExpediteurInscrit(),
    profil: settings.profil,
    agencyName: settings.agencyName ?? "",
    city: settings.offer?.city ?? "",
  });
  const texte = useMemo(
    () =>
      gabaritEmail(
        { accountId: settings.accountId, closerName: settings.closerName, agencyName: settings.agencyName, bookingUrl: settings.bookingUrl },
        inscrit,
      ).texte,
    [settings.accountId, settings.closerName, settings.agencyName, settings.bookingUrl, inscrit],
  );
  const accords: AccordsClient = reglages.accordsClient ?? {};
  return (
    <CarteAccord
      titre="Valide le premier email avant qu'il parte"
      quoi="le modèle d'email"
      texte={texte}
      accord={accords.email}
      enregistrer={(a) => regler({ accordsClient: { ...accords, email: a } })}
    />
  );
}

/** Le script d'appel, pour un compte client (monté sur `/appels`). */
export function AccordScriptAppel({ script }: { script: VerticalPlaybook }) {
  const { settings, patchSettings } = useAlpha();
  const reglages = settings.autopilote?.reglages ?? REGLAGES_AUTOPILOTE_DEFAUT;
  const etat = settings.autopilote?.etat ?? ETAT_AUTOPILOTE_VIDE;
  const accords: AccordsClient = reglages.accordsClient ?? {};
  return (
    <CarteAccord
      titre="Valide le script d'appel"
      quoi="le script d'appel"
      texte={texteScript(script)}
      accord={accords.script}
      enregistrer={(a) => patchSettings({ autopilote: { reglages: { ...reglages, accordsClient: { ...accords, script: a } }, etat } })}
    />
  );
}
