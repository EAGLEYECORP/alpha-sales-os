import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { POST } from "../app/api/pages-site/route";
import { lectureSitesAutorisee, planifier, ETAT_AUTOPILOTE_VIDE, REGLAGES_AUTOPILOTE_DEFAUT } from "../lib/autopilote-inscrit";

/**
 * La lecture des sites pour le pilote d'un COMPTE CLIENT (12/12/2026) :
 * une route qui transporte, un accord explicite du compte, et rien d'autre.
 * Site fictif (`.test`, RFC 2606).
 */

const SECRET = "secret-de-test-hs256-0123456789abcdef";
const COMPTES: Record<string, string | undefined> = {
  SUPABASE_JWT_SECRET: SECRET,
  NEXT_PUBLIC_SUPABASE_URL: "https://exemple.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: undefined,
  SITE_PASSWORD: undefined,
  REQUIRE_AUTH: undefined,
  OWNER_EMAILS: undefined,
};
function jeton(sub: string, email: string): string {
  const b64 = (x: string | Buffer) => Buffer.from(x).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  const h = b64(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const p = b64(JSON.stringify({ sub, email, exp: Math.floor(Date.now() / 1000) + 3600 }));
  return `${h}.${p}.${b64(createHmac("sha256", SECRET).update(`${h}.${p}`).digest())}`;
}
async function avecEnv(vars: Record<string, string | undefined>, fn: () => Promise<void>) {
  const avant: Record<string, string | undefined> = {};
  for (const k of Object.keys(vars)) {
    avant[k] = process.env[k];
    if (vars[k] === undefined) delete process.env[k];
    else process.env[k] = vars[k];
  }
  try {
    await fn();
  } finally {
    for (const k of Object.keys(vars)) {
      if (avant[k] === undefined) delete process.env[k];
      else process.env[k] = avant[k];
    }
  }
}
const requete = (url: string, cookie?: string) =>
  new NextRequest("http://local/api/pages-site", { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify({ url }) });

test("⚠⚠ la route refuse sans compte AVANT de sortir ; un compte connecté reçoit les pages (accueil + contact)", async () => {
  await avecEnv(COMPTES, async () => {
    const appels: string[] = [];
    const vrai = globalThis.fetch;
    globalThis.fetch = (async (e: string | URL | Request) => {
      const u = typeof e === "string" ? e : e instanceof URL ? e.toString() : e.url;
      appels.push(u);
      const pages: Record<string, string> = {
        "https://promoteur-demo.test/": '<html><body><a href="/contact">Contact</a></body></html>',
        "https://promoteur-demo.test/contact": "<html><body>contact@promoteur-demo.test</body></html>",
      };
      return pages[u] ? new Response(pages[u], { headers: { "content-type": "text/html" } }) : new Response("", { status: 404, headers: { "content-type": "text/html" } });
    }) as typeof fetch;
    try {
      const refus = await POST(requete("promoteur-demo.test"));
      assert.equal(refus.status, 401);
      assert.deepEqual(appels, [], "une requête anonyme a fait sortir notre serveur");
      const ok = await POST(requete("promoteur-demo.test", `alpha-jwt=${jeton("11111111-1111-4111-8111-111111111111", "client@exemple.fr")}`));
      assert.equal(ok.status, 200);
      const { pages } = (await ok.json()) as { pages: { url: string; html: string }[] };
      assert.deepEqual(pages.map((p) => p.url), ["https://promoteur-demo.test/", "https://promoteur-demo.test/contact"]);
    } finally {
      globalThis.fetch = vrai;
    }
  });
});

test("⚠⚠ sans l'accord du compte, le pilote ne lit aucun site ; avec, il les lit", () => {
  assert.equal(lectureSitesAutorisee(REGLAGES_AUTOPILOTE_DEFAUT), false, "la lecture des sites est ouverte par défaut");
  assert.equal(lectureSitesAutorisee({ lectureSitesServeur: true }), true);
  // Le moteur ne fournit la porte que sur accord : c'est elle qui ouvre `lectureSite`.
  const moteur = readFileSync(join(process.cwd(), "components/autopilote/moteur-autopilote.tsx"), "utf8");
  assert.match(moteur, /lectureSitesAutorisee\(etatCourant\(\)\.reglages\)\s*\?\s*\{\s*lirePagesSite/);
  // Et le planificateur n'en prévoit aucune sans cette capacité.
  const reglages = { ...REGLAGES_AUTOPILOTE_DEFAUT, actif: true, activites: ["41.10A"], zone: "69" };
  const fiche = { id: "a", company: "PROMOTEUR (DÉMO)", tags: ["registre"], notes: "Site : https://promoteur-demo.test", stage: "prospect", events: [] } as never;
  const sans = planifier([fiche], reglages, ETAT_AUTOPILOTE_VIDE, { boite: true, cleDropcontact: false }, new Date("2026-12-14T09:00:00Z"));
  assert.deepEqual(sans.lireSites, []);
  const avec = planifier([fiche], reglages, ETAT_AUTOPILOTE_VIDE, { boite: true, cleDropcontact: false, lectureSite: true }, new Date("2026-12-14T09:00:00Z"));
  assert.deepEqual(avec.lireSites, ["a"]);
});
