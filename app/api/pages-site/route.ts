import { NextResponse, type NextRequest } from "next/server";
import { resoudreDroits } from "@/lib/entitlements";
import { fetchSitePage, safePublicUrl } from "@/lib/site-fetch";
import { pagesUtiles } from "@/lib/lecture-site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * ─────────────────────────────────────────────────────────────────────
 * LES PAGES PUBLIQUES D'UN SITE, POUR LE PILOTE D'UN COMPTE CLIENT (12/12/2026).
 *
 * Décision de Zakaria : « concentre-toi sur le compte client, ajoute la lecture
 * des sites si tu bloques ». Mesuré le 09/12 : sans lecture des sites, un compte
 * client ne trouve d'email QUE par Dropcontact (sa clé, payante) — le pilote du
 * maître, lui, trouve les siens sur les sites (`lib/email-publie.ts`,
 * `lib/site-par-siren.ts`). Le navigateur ne peut pas lire un site tiers (CORS) :
 * cette route transporte, le TRI reste dans le navigateur (mêmes fonctions pures).
 *
 * ⚠⚠ ELLE ROUVRE UNE PARTIE DE LA DÉCISION DU 21/10, ET C'EST DIT : notre serveur
 * voit, le temps d'une requête, le DOMAINE qu'un client vise. Rien n'est gardé ni
 * journalisé ici, mais c'est une confiance demandée. D'où l'accord EXPLICITE du
 * compte (`lectureSitesServeur`, éteint par défaut) : sans lui, le navigateur
 * n'appelle jamais cette route (`lectureSitesAutorisee`).
 *
 * ⚠ Même garde-fous que la lecture de site de l'inscrit : session exigée (sinon
 * notre IP devient un lecteur public), même hôte, quatre pages au plus, SSRF
 * rejoué à chaque redirection (`fetchSitePage`), pages tronquées.
 * ─────────────────────────────────────────────────────────────────────
 */

const MAX_CARACTERES = 300_000;

export async function POST(req: NextRequest) {
  const droits = await resoudreDroits(req);
  if (!droits.tenantId && !droits.solo) {
    return NextResponse.json({ error: "Connecte-toi : la lecture des sites est réservée aux comptes.", code: "sans-session" }, { status: 401 });
  }
  let url = "";
  try {
    const body = (await req.json()) as { url?: unknown };
    url = typeof body.url === "string" ? body.url : "";
  } catch {
    return NextResponse.json({ error: "Corps de requête illisible." }, { status: 400 });
  }
  const sure = safePublicUrl(url);
  if (!sure) return NextResponse.json({ error: "Adresse de site non valide." }, { status: 400 });

  try {
    const accueil = await fetchSitePage(sure, MAX_CARACTERES);
    const suivantes = await Promise.allSettled(pagesUtiles(accueil.url, accueil.html).map((u) => fetchSitePage(u, MAX_CARACTERES)));
    const pages = [accueil, ...suivantes.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))];
    return NextResponse.json({ pages: pages.map((p) => ({ url: p.url, html: p.html })) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message.slice(0, 160) : "Site injoignable." }, { status: 502 });
  }
}
