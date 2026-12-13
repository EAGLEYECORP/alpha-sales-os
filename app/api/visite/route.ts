import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { creerLimiteur } from "@/lib/limiteur";
import { callerKey } from "@/lib/rate-limit";
import { traiterVisite, VISITES_PAR_CONNEXION } from "@/lib/visites";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * ─────────────────────────────────────────────────────────────────────
 * LE COMPTEUR DE VISITES — public, sans session, et sans rien retenir.
 *
 * Tout le raisonnement vit dans `lib/visites.ts` (`traiterVisite`). Ici :
 * l'IP ne sert qu'au budget anti-gonflage, EN MÉMOIRE ; seules l'étape et la
 * source partent en base. La réponse est toujours 204 — un compteur ne dit
 * rien de lui-même à qui l'appelle, et une panne de base ne casse aucun écran.
 * ─────────────────────────────────────────────────────────────────────
 */
const budget = creerLimiteur({ fenetreMs: 60 * 60_000 });

export async function POST(req: NextRequest) {
  let corps: unknown = null;
  try {
    corps = await req.json();
  } catch {
    corps = null;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  await traiterVisite({
    corps,
    origine: req.headers.get("origin"),
    hote: req.headers.get("host"),
    depasse: () => budget.bump(callerKey(req.headers), VISITES_PAR_CONNEXION),
    compter: async (e, s) => {
      if (!url || !cle) return;
      const db = createClient(url, cle, { auth: { persistSession: false } });
      const { error } = await db.rpc("compter_visite", { e, s });
      if (error) throw new Error(error.message);
    },
  });

  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
