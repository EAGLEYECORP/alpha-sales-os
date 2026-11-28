/**
 * Capture les écrans RÉELS du film « Ton agent, dans ta poche » (28/11/2026).
 *
 * L'app construite tourne comme pour un VISITEUR sans compte (socle gratuit,
 * `maitre: false`), dans une fenêtre de téléphone. On
 * remplace la RÉPONSE du réseau (lecture du site, registre, BODACC) par
 * `donnees.json` — produit par le vrai code dans `preparer.ts` —, jamais l'app :
 * ce sont les vrais champs, les vrais boutons et le vrai tri qui font les écrans.
 *
 *   npm run build
 *   npx next start -p 3112 &        (sans comptes ni mot de passe : un VISITEUR, socle gratuit)
 *   npx tsx scripts/video/compositions/agent-en-poche/preparer.ts
 *   node scripts/video/compositions/agent-en-poche/capturer.mjs
 *
 * Les PNG vont dans `caps/` (ignoré par git, régénérable).
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ici = dirname(fileURLToPath(import.meta.url));
const require_ = createRequire(join(ici, "../../../../package.json"));
const { chromium } = require_("playwright-core");
const BASE = process.env.ALPHA_URL ?? "http://127.0.0.1:3112";
const D = JSON.parse(readFileSync(join(ici, "donnees.json"), "utf8"));
const sortie = join(ici, "caps");
mkdirSync(sortie, { recursive: true });

const POLICES = {
  "Bricolage Grotesque": "BricolageGrotesque-700-latin.woff2",
  "Inter Tight": "InterTight-500-latin.woff2",
  "JetBrains Mono": "JetBrainsMono-500-latin.woff2",
};
const FEUILLE = Object.entries(POLICES)
  .map(([f, x]) => `@font-face{font-family:"${f}";font-style:normal;font-weight:100 900;font-display:block;src:url(https://fonts.gstatic.com/alpha-film/${x}) format("woff2")}`)
  .join("\n");

const nav = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome" });
const ctx = await nav.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2.5, timezoneId: "Europe/Paris", locale: "fr-FR" });
// Un navigateur NEUF d'inscrit : réglages d'usine, aucune fiche.
await ctx.addInitScript(() => {
  if (!sessionStorage.getItem("seme")) {
    localStorage.clear();
    sessionStorage.setItem("seme", "1");
  }
});
await ctx.route(/fonts\.googleapis\.com/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: FEUILLE }));
await ctx.route(/fonts\.gstatic\.com/, (r) => {
  const f = new URL(r.request().url()).pathname.split("/").pop() ?? "";
  if (!Object.values(POLICES).includes(f)) return r.fulfill({ status: 404, body: "" });
  return r.fulfill({ status: 200, contentType: "font/woff2", headers: { "access-control-allow-origin": "*" }, body: readFileSync(join(ici, f)) });
});
await ctx.route(/\/api\/onboarding\/site/, (r) =>
  r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ lecture: D.lecture, proposition: D.proposition }) }),
);
await ctx.route(/recherche-entreprises\.api\.gouv\.fr/, (r) =>
  r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(D.registre) }),
);
await ctx.route(/bodacc-datadila\.opendatasoft\.com/, (r) =>
  r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ total_count: 0, results: [] }) }),
);

const page = await ctx.newPage();
// ⚠ Serveur SANS comptes ni mot de passe : la porte ouverte au visiteur, au socle gratuit
// (`deploiementSansSerrure`) — exactement ce qu'un nouveau client trouve en arrivant.
const pret = async () => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
};
const ecran = async (nom) => {
  await page.screenshot({ path: join(sortie, nom + ".png") });
  return nom + ".png";
};
const inv = { frappeSite: [], bienvenue: [], frappeMetier: [], reperes: {} };
/**
 * ⚠ LES DÉCOUPES SE MESURENT, ELLES NE SE DEVINENT PAS : une première passe à l'œil
 * est tombée à côté dès que la mise en page a bougé (carte de validation reformulée).
 * On note, au moment de la capture, la boîte des éléments qui comptent, en pixels de
 * l'image (× 2,5), du haut du premier au bas du dernier.
 */
const repere = async (nom, debut, fin = debut, marge = 14) => {
  const a = await debut.boundingBox();
  const b = await fin.boundingBox();
  if (!a || !b) throw new Error(`repère ${nom} introuvable`);
  inv.reperes[nom] = { y0: Math.max(0, Math.round((a.y - marge) * 2.5)), y1: Math.min(2330, Math.round((b.y + b.height + marge) * 2.5)) };
};

// 1 · DONNE TON SITE — la frappe, lettre par lettre, dans le vrai champ.
await page.goto(BASE + "/bienvenue", { waitUntil: "networkidle" });
await pret();
const champ = page.locator('input[placeholder="monentreprise.fr"]');
await champ.click();
for (let i = 0; i <= D.site.length; i++) {
  if (i > 0) await champ.type(D.site[i - 1]);
  inv.frappeSite.push(await ecran(`site-${String(i).padStart(2, "0")}`));
}
await repere("site", page.getByText("L'adresse de ton site", { exact: false }).first(), page.getByRole("button", { name: /Configurer Alpha/ }));
await champ.press("Enter");
// Les réglages se posent un à un (420 ms) : une image par étape révélée.
for (let i = 0; i < 9; i++) {
  await page.waitForTimeout(470);
  inv.bienvenue.push(await ecran(`bienvenue-${i}`));
  if (i === 0) await repere("bienvenue", page.locator("h1").first(), page.getByText("Ton entreprise").first(), 30);
}
await page.waitForTimeout(800);
inv.bienvenue.push(await ecran("bienvenue-fin"));
const valider = page.getByRole("button", { name: /Valider|C'est bon|Appliquer/ }).first();
if (await valider.count()) await valider.click();
await page.waitForTimeout(600);

// 2 · IL TROUVE TES CLIENTS — au registre officiel.
await page.goto(BASE + "/trouver", { waitUntil: "networkidle" });
await pret();
inv.trouver0 = await ecran("trouver-0");
const metier = page.locator('input[placeholder^="plombiers"]');
await metier.fill("");
await metier.click();
const mot = "comptables";
for (let i = 1; i <= mot.length; i++) {
  await metier.type(mot[i - 1]);
  if (i % 2 === 0 || i === mot.length) inv.frappeMetier.push(await ecran(`metier-${String(i).padStart(2, "0")}`));
}
await page.getByRole("button", { name: /Experts-comptables/ }).first().click();
await page.locator("#zone").fill("69");
await page.waitForTimeout(300);
inv.trouver1 = await ecran("trouver-1");
await repere("trouver1", page.getByText("Qui vises-tu ?").first(), page.locator("#zone"));
await page.getByRole("button", { name: /Chercher dans le registre/ }).click();
await page.waitForTimeout(1500);
await page.getByRole("button", { name: /Importer \d+ entreprise/ }).scrollIntoViewIfNeeded().catch(() => {});
await page.evaluate(() => window.scrollTo(0, 0));
const res = page.locator("text=CABINET COMPTABLE DES TERRASSES").first();
await res.scrollIntoViewIfNeeded();
await page.evaluate(() => window.scrollBy(0, -160));
await page.waitForTimeout(400);
inv.trouver2 = await ecran("trouver-2");
await repere("trouver2", page.getByText(/^\d+ entreprises$/).first(), page.locator("text=EXPERTISE ET CHIFFRES").first(), 40);
const imp = page.getByRole("button", { name: /Importer \d+ entreprise/ });
await imp.scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
inv.trouver3 = await ecran("trouver-3");
await imp.click();
await page.waitForTimeout(800);
// ⚠ La barre du bas est FIXE : la ligne « ajoutées » tombait dessous (vu à la planche).
await page.getByText(/ajoutées dans ton CRM/).first().evaluate((el) => el.scrollIntoView({ block: "center" }));
await page.waitForTimeout(300);
inv.trouver4 = await ecran("trouver-4");
await repere("trouver4", page.locator("text=BILAN PLUS").last(), page.getByText(/ajoutées dans ton CRM/).first(), 30);

// 3 · TU VALIDES SON PREMIER EMAIL — rien ne part sans toi.
await page.goto(BASE + "/autopilote", { waitUntil: "networkidle" });
await pret();
const carte = page.locator("text=Valide le premier email avant").first();
await carte.evaluate((el) => el.scrollIntoView({ block: "start" }));
await page.evaluate(() => window.scrollBy(0, -130));
await page.waitForTimeout(400);
inv.email0 = await ecran("email-0");
await repere("email", carte, page.getByText(/Je n'écris pas au hasard/).first(), 40);
await page.goto(BASE + "/autopilote", { waitUntil: "networkidle" });
await pret();
inv.autopiloteHaut = await ecran("autopilote-haut");

// 4 · IL TRAVAILLE — et te dit ce qui t'attend.
await page.goto(BASE + "/travail", { waitUntil: "networkidle" });
await pret();
inv.travail0 = await ecran("travail-0");
await repere("travail", page.locator("h1").first(), page.getByText(/^Ouvertes$/i).first(), 120);
await repere("barre", page.locator('nav[aria-label^="Navigation"]'), page.locator('nav[aria-label^="Navigation"]'), 0);
await page.evaluate(() => window.scrollBy(0, 600));
await page.waitForTimeout(400);
inv.travail1 = await ecran("travail-1");

await page.goto(BASE + "/appels", { waitUntil: "networkidle" });
await pret();
inv.appels = await ecran("appels-0");

writeFileSync(join(sortie, "inventaire.json"), JSON.stringify(inv, null, 2));
await nav.close();
console.log("ok", sortie);
