import { NextResponse, type NextRequest } from "next/server";
import { resoudreDroits } from "@/lib/entitlements";
import { creerLimiteur } from "@/lib/limiteur";
import { callerKey } from "@/lib/rate-limit";
import { fetchSitePage, safePublicUrl, type PageBrute } from "@/lib/site-fetch";
import { lireSite, pagesUtiles, propositionDepuisLecture, PAR_VISITEUR, TOUS_VISITEURS, type Registre } from "@/lib/lecture-site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * ─────────────────────────────────────────────────────────────────────
 * « DONNE TON SITE, ALPHA SE CONFIGURE » — la lecture, côté serveur.
 *
 * Le navigateur ne peut pas lire un site tiers (CORS) : c'est ici qu'on va
 * chercher l'accueil, puis au plus trois pages internes (contact, mentions
 * légales, à propos). La lecture elle-même est pure (`lib/lecture-site.ts`) ;
 * cette route ne fait que transporter.
 *
 * ⚠ ELLE NE DÉPENSE RIEN CHEZ NOUS : aucun modèle, aucun crédit — des
 * requêtes HTTP vers le site de l'inscrit et, si un SIREN y est écrit, une
 * vers le registre public. D'où son chemin gratuit (`/settings`) : c'est le
 * premier geste d'un compte qui n'a encore rien acheté.
 *
 * ⚠ ELLE NE LIT QUE CE SITE. Même hôte, quatre pages au plus, garde-fou SSRF
 * rejoué à chaque redirection (`fetchSitePage`). Ce n'est pas un aspirateur :
 * c'est le site de la personne connectée, qu'elle a elle-même tapé.
 *
 * ⚠ ELLE N'ÉCRIT RIEN. Elle rend une lecture et une proposition ; c'est
 * l'écran qui les montre, l'inscrit qui valide, le store qui applique.
 *
 * ⚠⚠ ELLE EXIGE UNE SESSION (13/10/2026). Son chemin métier est `/settings`,
 * commun — donc ouvert à TOUTE requête, même sans compte. Mesuré en relisant
 * `peutOuvrir` : un chemin commun ne demande rien. N'importe qui pouvait donc
 * faire lire n'importe quel site public PAR NOTRE SERVEUR : notre IP qui
 * frappe, notre bande passante, sans compte ni limite. C'est exactement ce
 * que le freemium refuse d'offrir à un inconnu. Un inscrit (ou notre poste
 * en mode solo) passe ; une requête anonyme reçoit 401.
 *
 * ⚠⚠ ROUVERTE AU VISITEUR, SOUS BUDGET (13/12/2026). Depuis le 27/10 l'app
 * s'ouvre sans compte, et le post LinkedIn du 28/11 envoie sur `/bienvenue`.
 * Vu au rendu : le visiteur collait son site et lisait « Connecte-toi
 * d'abord » — sans lien pour le faire. Le premier geste du produit était une
 * impasse pour TOUS ceux qui arrivaient de la publicité.
 * Ce que le 401 protégeait reste protégé autrement :
 *  · un budget par connexion (`PAR_VISITEUR` lectures par heure) et un budget
 *    global des anonymes par instance (`TOUS_VISITEURS`) — au-delà, 429 ;
 *  · la route ne rend que des CHAMPS lus (nom, ville, SIREN…), jamais le HTML :
 *    elle ne vaut rien comme relais pour lire un site à notre place ;
 *  · le garde-fou SSRF et la borne « même hôte, quatre pages » sont inchangés.
 * Un inscrit connecté n'a aucun budget, comme avant.
 * ─────────────────────────────────────────────────────────────────────
 */

const HEURE = 60 * 60_000;
const parConnexion = creerLimiteur({ fenetreMs: HEURE });
const global = creerLimiteur({ fenetreMs: HEURE });

/**
 * Le registre national (API publique, sans clé) — pour la raison sociale et
 * la ville du siège.
 *
 * ⚠ Une panne du registre ne fait pas tomber la lecture : on rend `null` et
 * le site suffit. Ce n'est qu'un recoupement.
 */
async function lireRegistre(siren: string): Promise<Registre | null> {
  try {
    const res = await fetch(`https://recherche-entreprises.api.gouv.fr/search?q=${siren}&per_page=1`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      results?: { siren?: string; nom_complet?: string; siege?: { libelle_commune?: string } }[];
    };
    const r = json.results?.find((x) => x.siren === siren);
    if (!r?.nom_complet) return null;
    return { raisonSociale: r.nom_complet.slice(0, 80), ville: (r.siege?.libelle_commune ?? "").slice(0, 40) };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const droits = await resoudreDroits(req);
  if (!droits.tenantId && !droits.solo) {
    // ⚠ La connexion d'abord, et le `||` court-circuite : une connexion déjà
    // refusée ne consomme pas le budget global — sinon une seule IP qui
    // insiste l'épuiserait pour tous les autres visiteurs.
    const depasse = parConnexion.bump(callerKey(req.headers), PAR_VISITEUR) || global.bump("tous", TOUS_VISITEURS);
    if (depasse) {
      return NextResponse.json(
        {
          error: "Trop de lectures depuis cette connexion. Réessaie dans une heure, ou remplis à la main — ça marche aussi bien.",
          code: "budget-visiteur",
        },
        { status: 429 }
      );
    }
  }

  let url = "";
  try {
    const body = (await req.json()) as { url?: unknown };
    url = typeof body.url === "string" ? body.url : "";
  } catch {
    return NextResponse.json({ error: "Corps de requête illisible." }, { status: 400 });
  }
  const sure = safePublicUrl(url);
  if (!sure) {
    return NextResponse.json({ error: "Adresse de site non valide — par exemple : monentreprise.fr" }, { status: 400 });
  }

  let accueil: PageBrute;
  try {
    accueil = await fetchSitePage(sure);
  } catch (e) {
    return NextResponse.json(
      { error: `Impossible de lire ce site : ${e instanceof Error ? e.message : "erreur inconnue"}` },
      { status: 422 }
    );
  }

  // Les pages internes en parallèle ; une page qui échoue n'empêche rien.
  const suivantes = await Promise.allSettled(pagesUtiles(accueil.url, accueil.html).map((u) => fetchSitePage(u)));
  const pages = [accueil, ...suivantes.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))];

  const lecture = lireSite(pages);
  if (lecture.siren) lecture.registre = await lireRegistre(lecture.siren.valeur);

  return NextResponse.json({ lecture, proposition: propositionDepuisLecture(lecture) });
}
