import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import {
  ETAPES,
  SOURCES,
  entonnoirVisites,
  lireVisite,
  sourceDe,
  traiterVisite,
  lireVisites,
  type Etape,
  type SourceVisite,
} from "../lib/visites";
import { POST } from "../app/api/visite/route";

/**
 * ─────────────────────────────────────────────────────────────────────
 * LE COMPTEUR DE VISITES (13/12/2026) — ce qu'il compte, et surtout ce
 * qu'il ne PEUT pas recevoir. Voir `lib/visites.ts`.
 * ─────────────────────────────────────────────────────────────────────
 */
const lire = (f: string) => readFileSync(join(process.cwd(), f), "utf8");

test("⚠⚠ le compteur ne reçoit QUE { e, s } — un champ de plus et rien n'est compté", () => {
  assert.deepEqual(lireVisite({ e: "vitrine", s: "linkedin" }), { e: "vitrine", s: "linkedin" });
  for (const corps of [
    { e: "vitrine", s: "linkedin", ip: "198.51.100.7" },
    { e: "vitrine", s: "linkedin", page: "https://exemple.example/?email=a@b.example" },
    { e: "vitrine" },
    { e: "inconnue", s: "linkedin" },
    { e: "vitrine", s: "https://www.linkedin.com/feed/" },
    ["vitrine", "linkedin"],
    null,
    "vitrine",
  ]) {
    assert.equal(lireVisite(corps), null, JSON.stringify(corps));
  }
});

test("la source est une CATÉGORIE, jamais une adresse", () => {
  const ici = "alpha.exemple.example";
  assert.equal(sourceDe("https://www.linkedin.com/feed/update/xyz", ici), "linkedin");
  assert.equal(sourceDe("https://lnkd.in/abc", ici), "linkedin");
  assert.equal(sourceDe("https://www.google.fr/", ici), "google");
  assert.equal(sourceDe("https://www.google.com/search?q=x", ici), "google");
  assert.equal(sourceDe("https://notgoogle.example/", ici), "autre");
  assert.equal(sourceDe("https://alpha.exemple.example/vitrine", ici), "direct", "un passage interne n'est pas une source");
  assert.equal(sourceDe("", ici), "direct");
  assert.equal(sourceDe("pas une url", ici), "direct");
  for (const s of ["linkedin", "google", "autre", "direct"]) assert.ok(SOURCES.includes(s as SourceVisite));
});

test("⚠⚠ traiterVisite : ne compte QUE l'étape et la source, refuse avant de compter", async () => {
  const appels: [Etape, SourceVisite][] = [];
  const compter = async (e: Etape, s: SourceVisite) => {
    appels.push([e, s]);
  };
  const base = { origine: "https://alpha.exemple.example", hote: "alpha.exemple.example", depasse: () => false, compter };

  assert.equal(await traiterVisite({ ...base, corps: { e: "essai", s: "linkedin" } }), "compte");
  assert.deepEqual(appels, [["essai", "linkedin"]]);

  assert.equal(await traiterVisite({ ...base, corps: { e: "essai", s: "linkedin", x: 1 } }), "refuse");
  assert.equal(await traiterVisite({ ...base, corps: { e: "essai", s: "linkedin" }, depasse: () => true }), "hors-budget");
  assert.equal(
    await traiterVisite({ ...base, origine: "https://gonfleur.example", corps: { e: "essai", s: "linkedin" } }),
    "autre-origine",
    "un autre site ne fait pas monter nos compteurs"
  );
  assert.equal(appels.length, 1, "un refus a quand même compté");

  // Une panne de base ne jette rien : un compteur ne casse aucun écran.
  const enPanne = await traiterVisite({
    ...base,
    corps: { e: "essai", s: "direct" },
    compter: async () => {
      throw new Error("base injoignable");
    },
  });
  assert.equal(enPanne, "panne");
});

test("le budget se consomme APRÈS la validation — un corps refusé ne mange pas le budget", async () => {
  let consomme = 0;
  await traiterVisite({
    corps: { e: "nope", s: "direct" },
    origine: null,
    hote: "h",
    depasse: () => {
      consomme += 1;
      return false;
    },
    compter: async () => undefined,
  });
  assert.equal(consomme, 0);
});

test("la route répond 204 dans tous les cas, base absente comprise", async () => {
  const req = (corps: unknown) =>
    new NextRequest("http://local/api/visite", {
      method: "POST",
      headers: { "content-type": "application/json", host: "local" },
      body: JSON.stringify(corps),
    });
  assert.equal((await POST(req({ e: "vitrine", s: "direct" }))).status, 204);
  assert.equal((await POST(req({ n: "importe quoi" }))).status, 204);
});

test("l'entonnoir somme par étape et par source, borné à la période, sans renommer l'inconnu", () => {
  const lignes = [
    { jour: "2026-12-13", etape: "vitrine", source: "linkedin", n: 5 },
    { jour: "2026-12-10", etape: "vitrine", source: "direct", n: 2 },
    { jour: "2026-12-01", etape: "vitrine", source: "linkedin", n: 100 }, // hors des 7 jours
    { jour: "2026-12-13", etape: "essai", source: "linkedin", n: 3 },
    { jour: "2026-12-13", etape: "retiree", source: "linkedin", n: 9 },
    { jour: "2026-12-13", etape: "essai", source: "inconnue", n: 9 },
  ];
  const e = entonnoirVisites(lignes, 7, "2026-12-13");
  assert.deepEqual(e.parEtape.map((x) => x.etape), [...ETAPES], "l'ordre des étapes EST l'entonnoir");
  const vitrine = e.parEtape.find((x) => x.etape === "vitrine")!;
  assert.equal(vitrine.total, 7);
  assert.equal(vitrine.parSource.linkedin, 5);
  assert.equal(e.parEtape.find((x) => x.etape === "essai")!.total, 3);
  assert.equal(entonnoirVisites(lignes, 30, "2026-12-13").parEtape[0].total, 107);
});

test("une lecture impossible rend null, jamais un entonnoir à zéro", async () => {
  assert.equal(await lireVisites(null, new Date()), null);
  assert.equal(await lireVisites(async () => ({ data: null, error: { message: "fonction absente" } }), new Date()), null);
  const ok = await lireVisites(async () => ({ data: [], error: null }), new Date());
  assert.ok(ok, "une base qui répond « aucune ligne » est un vrai zéro");
});

test("⚠⚠ la BASE refuse ce que l'application refuse : mêmes listes, aucune colonne en plus", () => {
  const sql = lire("supabase/migrations/021-visites.sql");
  const table = sql.slice(sql.indexOf("create table if not exists public.visites"), sql.indexOf(");", sql.indexOf("create table")));
  const colonnes = [...table.matchAll(/^\s+(\w+)\s+(date|text|bigint)/gm)].map((m) => m[1]);
  assert.deepEqual(colonnes, ["jour", "etape", "source", "n"], "une colonne de plus pourrait recevoir une donnée personnelle");
  for (const e of ETAPES) assert.match(table, new RegExp(`'${e}'`), `étape ${e} absente de la contrainte`);
  for (const s of SOURCES) assert.match(table, new RegExp(`'${s}'`), `source ${s} absente de la contrainte`);
  assert.match(sql, /revoke all on public\.visites from anon, authenticated/);
  assert.match(sql, /revoke all on function public\.compter_visite\(text, text\) from public, anon, authenticated/);
});

test("le compteur est public (visiteur sans session), et le navigateur respecte « ne pas me suivre »", () => {
  assert.match(lire("middleware.ts"), /"\/api\/visite"/);
  const client = lire("components/compteur-visite.tsx");
  assert.match(client, /doNotTrack/);
  assert.match(client, /globalPrivacyControl/);
});

test("chaque étape est branchée quelque part — un compteur jamais appelé mentirait par zéro", () => {
  const sources = [
    "app/vitrine/page.tsx",
    "app/(app)/bienvenue/page.tsx",
    "app/(app)/trouver/page.tsx",
  ].map(lire).join("\n");
  for (const e of ETAPES) {
    assert.match(sources, new RegExp(`(etape="${e}"|compterVisite\\("${e}"\\))`), `l'étape ${e} n'est comptée nulle part`);
  }
});

test("la politique de confidentialité dit ce qui est compté", () => {
  const p = lire("site/confidentialite.html");
  assert.match(p, /compte ses visites de façon anonyme/);
  assert.doesNotMatch(p, /À compléter selon l'outil de mesure/i);
});
