import { expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  CARDS,
  cardInfo,
  expectCatalogDownloaded,
  expectSynced,
  goToDecksList,
  syncStatus,
  type DeckRead,
} from "./app";
import type { Api } from "./backend";
import { FRONTEND_DIR } from "./env";
import type { Lot14Nav } from "./lot14";
import { openImportSheet, pasteIntoImport } from "./lot9";
import { waitForServiceWorkerControlAt } from "./play";
import { goToDecksDesktop } from "../../e2e-desktop-real/support/nav";
import { deckAction } from "./deckMenu";

/**
 * Scénarios de bout en bout du Lot 17 (A4, `docs/lots/17-manques-assemblage/plan.md`), écrits une
 * fois pour les deux largeurs et appelés par `tests/e2e-real/lot17-manques.spec.ts` (390 px) et
 * `tests/e2e-desktop-real/lot17-manques.spec.ts` (1440 px), contre le VRAI back :
 *
 * - `checklistScreen` : la checklist d'un deck (« <qté>x <nom> », « POD » à droite, des cases par exemplaire : grisée si réel, colorée si un libre de la collection pourrait remplacer le proxy, vide sinon) ;
 * - `checklistPdf` : son rendu PDF par `page.pdf()` en média `print`, une page A4 ;
 * - `renamedStatuses` : « Complet » et « En préparation » sur les onglets, l'accueil et le badge du deck ;
 * - `completeWhenLegalWithoutProxy`, `takeStockMakesComplete`, `refreshAddingProxyMakesPreparation` : le statut
 *   calculé (P11), légal et sans proxy = Complet, sinon En préparation ;
 * - `advancedIconInDeck` : l'icône ADV d'une ligne de crypte advanced.
 *
 * Catalogue de test : dix cartes (`krcg_vtes.json`). « Aabbt Kindred » (G2) y est la seule carte
 * avec une impression POD ; Awe, Aura Absorption et 419 Operation n'en ont pas. Les scénarios qui
 * demandent un deck de taille réelle ajoutent les 65 cartes des exports VDB (`importVdbCatalog`).
 *
 * Quand `E2E_CAPTURE_DIR` est posé, les scénarios y enregistrent captures et PDF (sans incidence sur
 * les assertions) ; sans lui, `capture` ne fait rien.
 */

interface Fixtures {
  page: Page;
  context: BrowserContext;
  api: Api;
}

interface CardRef {
  id: number;
  latest_card_set_id: number;
  card_set_ids: number[];
}

interface InventoryRead {
  id: number;
  name: string;
  kind: string;
}

const CATALOG_SIZE_WITH_EXPORTS = 75;
const VDB_DECK_ID = "31203cb9e";
const VDB_DECK_NAME = "Brujah Trophy Hunter (29-08-2009) [by Guillermo Gutierrez]";

// --- Outils ------------------------------------------------------------------

function captureDir(): string | null {
  const dir = process.env.E2E_CAPTURE_DIR;
  if (!dir) return null;
  mkdirSync(dir, { recursive: true });
  return dir;
}

const widthOf = (nav: Lot14Nav) => (nav.desktop ? "1440" : "390");

async function capture(page: Page, nav: Lot14Nav, name: string): Promise<void> {
  const dir = captureDir();
  if (!dir) return;
  await page.screenshot({ path: path.join(dir, `${widthOf(nav)}-${name}.png`), fullPage: true });
}

const goHash = (page: Page, hash: string) =>
  page.evaluate((target) => {
    window.location.hash = target;
  }, hash);

async function goToDecks(page: Page, nav: Lot14Nav): Promise<void> {
  if (nav.desktop) await goToDecksDesktop(page);
  else await goToDecksList(page);
}

const deckKey = (id: number) => `id:${id}`;

const fixtureText = (name: string): string =>
  readFileSync(path.join(FRONTEND_DIR, "tests", "fixtures", "vdb", name), "utf-8");

type VdbCards = Record<string, number | { q: number }>;
const quantityOf = (entry: number | { q: number }) => (typeof entry === "number" ? entry : entry.q);

/** Catalogue téléchargé, file vide, page contrôlée par le service worker (rechargement hors ligne possible). */
async function openReady(nav: Lot14Nav, { page }: Fixtures, catalogSize = 10): Promise<void> {
  await nav.open(page);
  await expectCatalogDownloaded(page, catalogSize);
  await expectSynced(page);
  await waitForServiceWorkerControlAt(page, nav.desktop);
  await expectCatalogDownloaded(page, catalogSize);
  await expectSynced(page);
}

async function putStock(
  api: Api,
  card: CardRef,
  language: string,
  quantity: number,
  inventoryId?: number,
): Promise<void> {
  await api.post(
    "/stock",
    {
      card_id: card.id,
      language_code: language,
      card_set_id: card.latest_card_set_id,
      quantity_owned: quantity,
      ...(inventoryId === undefined ? {} : { inventory: { inventory_id: inventoryId } }),
    },
    201,
  );
}

interface DeckLine {
  card: CardRef;
  quantity: number;
  proxy: number;
}

async function newDeck(api: Api, name: string, lines: DeckLine[]): Promise<number> {
  const deck = await api.post<{ id: number }>("/decks", { name, proxy_allowed: true }, 201);
  for (const { card, quantity, proxy } of lines) {
    await api.post(
      `/decks/${deck.id}/cartes`,
      {
        card_id: card.id,
        language_code: "EN",
        card_set_id: card.latest_card_set_id,
        quantity,
        proxy_quantity: proxy,
      },
      201,
    );
  }
  return deck.id;
}

async function deckNamed(api: Api, name: string): Promise<DeckRead> {
  const decks = await api.get<Array<{ id: number; name: string }>>("/decks?state=all&limit=200");
  const found = decks.filter((deck) => deck.name === name);
  expect(found, `deck « ${name} » au serveur`).toHaveLength(1);
  return api.get<DeckRead>(`/decks/${found[0].id}`);
}

type VekndCard = CardRef & { vekn_id: number };

/** Les cartes du catalogue étendu (`importVdbCatalog`), par identifiant VEKN. */
export async function vdbCatalog(api: Api): Promise<(vekn: number) => VekndCard> {
  await api.importVdbCatalog();
  const catalog = await api.get<VekndCard[]>("/cartes?limit=200");
  return (vekn) => {
    const found = catalog.find((card) => card.vekn_id === vekn);
    if (!found) throw new Error(`carte ${vekn} absente du catalogue du test`);
    return found;
  };
}

/**
 * Un deck de taille réelle : la liste « avant » de VDB (13 vampires en G4 et G5, 90 cartes de
 * bibliothèque, légale), tout en proxy par défaut. `proxyOf(vekn)` rend les proxies voulus pour une
 * carte ; les exemplaires réels sont alors posés dans « Non rangé » (réservés par le deck), et
 * `extraFree(vekn)` ajoute des libres.
 */
export async function newFullDeck(
  api: Api,
  byVekn: (vekn: number) => VekndCard,
  name: string,
  options: { stock?: boolean; proxyOf?: (vekn: number, quantity: number) => number; extraFree?: (vekn: number, quantity: number) => number } = {},
): Promise<number> {
  const cards = (JSON.parse(fixtureText("maj-avant-api.json")) as { cards: VdbCards }).cards;
  const lines: DeckLine[] = [];
  for (const [vekn, entry] of Object.entries(cards)) {
    const quantity = quantityOf(entry);
    const card = byVekn(Number(vekn));
    const proxy = options.proxyOf ? options.proxyOf(Number(vekn), quantity) : quantity;
    const owned = quantity - proxy + (options.extraFree?.(Number(vekn), quantity) ?? 0);
    if (owned > 0 && options.stock !== false) await putStock(api, card, "EN", owned);
    lines.push({ card, quantity, proxy });
  }
  return newDeck(api, name, lines);
}

// --- Le jeu de données des manques --------------------------------------------

const AABBT = "Aabbt Kindred";
const BINDER = "Classeur Toreador";

/**
 * Deux decks en préparation avec des proxies, des libres dans « Non rangé » et dans un classeur :
 *
 * - « Manques A » : Aabbt Kindred ×3 (POD), Awe ×3, 419 Operation ×2, tout en proxy ;
 * - « Manques B » : Aura Absorption ×2 (pas en POD), Awe ×1, tout en proxy ;
 * - libres : Awe ×1 dans « Non rangé », 419 Operation ×2 dans « Classeur Toreador ».
 *
 * Tous decks : Awe a 4 proxies pour 1 libre (1 à prendre, 3 à commander), 419 Operation est servi
 * en entier par le classeur, Aabbt Kindred (3) est à commander en POD, Aura Absorption (2) hors POD.
 * Avec `realTarbaby`, « Manques A » joue aussi un Tarbaby Jack (G3) réel, pris dans « Non rangé ».
 */
async function seedMissing(api: Api, options: { realTarbaby?: boolean } = {}) {
  const aabbt = await cardInfo(api, AABBT);
  const awe = await cardInfo(api, CARDS.awe);
  const aura = await cardInfo(api, CARDS.aura);
  const operation = await cardInfo(api, CARDS.operation419);
  const tarbaby = await cardInfo(api, CARDS.tarbaby);
  const binder = await api.post<InventoryRead>(
    "/inventaires",
    { name: BINDER, kind: "binder", icon: "books", color: "green" },
    201,
  );
  await putStock(api, awe, "EN", 1);
  await putStock(api, operation, "EN", 2, binder.id);
  const linesA: DeckLine[] = [
    { card: aabbt, quantity: 3, proxy: 3 },
    { card: awe, quantity: 3, proxy: 3 },
    { card: operation, quantity: 2, proxy: 2 },
  ];
  if (options.realTarbaby) {
    await putStock(api, tarbaby, "EN", 1);
    linesA.push({ card: tarbaby, quantity: 1, proxy: 0 });
  }
  const a = await newDeck(api, "Manques A", linesA);
  const b = await newDeck(api, "Manques B", [
    { card: aura, quantity: 2, proxy: 2 },
    { card: awe, quantity: 1, proxy: 1 },
  ]);
  return { aabbt, awe, aura, operation, tarbaby, binder, a, b };
}

// --- 1. La checklist d'assemblage ----------------------------------------------

const checklistCard = (page: Page, cardId: number): Locator =>
  page.locator(`[data-testid="checklist-card"][data-card-id="${cardId}"]`);

export async function checklistScreen(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const { awe, operation, aabbt, tarbaby } = await seedMissing(api, { realTarbaby: true });
  await openReady(nav, f);

  await nav.openDeck(page, "Manques A");
  await (await deckAction(page, "deck-checklist-link")).click();
  await expect(page.getByTestId("deck-checklist-page")).toBeVisible();
  await expect(page.getByTestId("checklist-title")).toHaveText("Manques A");
  await expect(page.getByTestId("checklist-counts")).toContainText(/Crypte : 4 cartes · Bibliothèque : 5 cartes/);
  await expect(page.getByTestId("checklist-card")).toHaveCount(4);
  await expect(page.getByTestId("checklist-section").first()).toHaveAttribute("data-section", "crypt");

  // Une case par exemplaire : 3 + 1 en crypte, 3 + 2 en bibliothèque. La légende, dans la même feuille,
  // porte ses trois cases d'exemple (une par état) : on compte donc les cases des lignes de cartes,
  // pas celles de `deck-checklist` tout entier (12 = 9 + 3 de légende).
  const cards = page.getByTestId("checklist-card");
  await expect(cards.locator(".ck-box")).toHaveCount(9);
  await expect(page.getByTestId("deck-checklist").locator(".ck-box")).toHaveCount(12);
  await expect(page.getByTestId("checklist-legend").locator(".ck-box")).toHaveCount(3);
  await expect(checklistCard(page, aabbt.id).locator(".ck-box")).toHaveCount(3);
  await expect(checklistCard(page, awe.id).locator(".ck-box")).toHaveCount(3);

  // « <qté>x <nom> » à gauche ; « POD » à droite seulement pour Aabbt Kindred (G2), la seule carte POD du catalogue de test.
  await expect(checklistCard(page, awe.id)).toContainText(/3\s*x\s*Awe/);
  await expect(checklistCard(page, aabbt.id)).toContainText(/3\s*x\s*Aabbt Kindred \(G2\)/);
  await expect(checklistCard(page, tarbaby.id)).toContainText(/1\s*x\s*Tarbaby Jack \(G3\)/);
  await expect(page.getByTestId("checklist-pod")).toHaveCount(1);
  await expect(checklistCard(page, aabbt.id).getByTestId("checklist-pod")).toHaveText("POD");
  for (const card of [awe, operation, tarbaby]) {
    await expect(checklistCard(page, card.id).getByTestId("checklist-pod")).toHaveCount(0);
  }
  // Aucune autre mention : ni rangement, ni « proxy », ni « libre dans ».
  // (La légende, elle, nomme « proxy » : on regarde les lignes de cartes seules.)
  await expect(cards.filter({ hasText: /libre dans|proxy|Non rangé/i })).toHaveCount(0);
  await expect(cards.filter({ hasText: BINDER })).toHaveCount(0);
  // Plus d'invite « Prendre dans la collection » dans la checklist.
  await expect(page.getByTestId("deck-checklist")).not.toContainText("Prendre dans la collection");
  await expect(page.getByTestId("deck-checklist").getByTestId("deck-take-stock")).toHaveCount(0);
  // Les parts (groupes de cases d'une même nature, sans texte) : Tarbaby réel ; Aabbt à se procurer ;
  // 419 Operation et Awe en partie couverts par un libre ; Awe pour le reste à se procurer.
  const parts = page.getByTestId("checklist-part");
  await expect(parts).toHaveCount(5);
  await expect(parts.and(page.locator('[data-kind="real"]'))).toHaveCount(1);
  await expect(parts.and(page.locator('[data-kind="free"]'))).toHaveCount(2);
  await expect(parts.and(page.locator('[data-kind="proxy"]'))).toHaveCount(2);
  // Trois états de case : grisée (« in-deck », exemplaire réel), colorée (« in-collection », proxy qu'un
  // libre de la collection pourrait remplacer : Awe 1 dans « Non rangé », 419 Operation 2 dans le classeur),
  // vide sans data-state (proxy à se procurer).
  const state = (cardId: number, kind: "in-deck" | "in-collection") =>
    checklistCard(page, cardId).locator(`.ck-box[data-state="${kind}"]`);
  const empty = (cardId: number) => checklistCard(page, cardId).locator(".ck-box:not([data-state])");
  await expect(cards.locator('.ck-box[data-state="in-deck"]')).toHaveCount(1);
  await expect(cards.locator('.ck-box[data-state="in-collection"]')).toHaveCount(3);
  await expect(cards.locator(".ck-box:not([data-state])")).toHaveCount(5);
  await expect(state(tarbaby.id, "in-deck")).toHaveCount(1);
  await expect(state(awe.id, "in-collection")).toHaveCount(1);
  await expect(empty(awe.id)).toHaveCount(2);
  await expect(state(operation.id, "in-collection")).toHaveCount(2);
  await expect(empty(operation.id)).toHaveCount(0);
  await expect(empty(aabbt.id)).toHaveCount(3);
  await expect(state(aabbt.id, "in-collection")).toHaveCount(0);
  await expect(state(aabbt.id, "in-deck")).toHaveCount(0);

  // La légende, en bas de la page, explique les cases et « POD ».
  const legend = page.getByTestId("checklist-legend");
  await expect(legend).toBeVisible();
  await expect(legend).toContainText("POD");

  // Une case se coche, sans rien écrire (pas de réseau, pas de file).
  // Sur une case colorée, le survol ouvre la bulle des rangements sans rien déplacer : la case reste
  // où elle est et le clic la coche.
  const box = checklistCard(page, awe.id).locator('.ck-box[data-state="in-collection"]').first();
  const before = await box.boundingBox();
  await box.hover();
  await expect(checklistCard(page, awe.id).getByTestId("checklist-free-where")).toBeVisible();
  const during = await box.boundingBox();
  expect(during).toEqual(before);
  // La bulle se place à gauche du groupe de cases, centrée sur la ligne : elle ne recouvre aucune case,
  // ni celle de la ligne ni celles des lignes voisines, et reste dans la fenêtre.
  const bubble = await checklistCard(page, awe.id).getByTestId("checklist-free-where").boundingBox();
  const group = await checklistCard(page, awe.id).getByTestId("checklist-free").boundingBox();
  const viewport = page.viewportSize();
  expect(bubble && group && viewport).toBeTruthy();
  expect(bubble!.x + bubble!.width).toBeLessThanOrEqual(group!.x);
  expect(bubble!.x).toBeGreaterThanOrEqual(0);
  expect(Math.abs(bubble!.y + bubble!.height / 2 - (group!.y + group!.height / 2))).toBeLessThanOrEqual(2);
  const overlaps = await page.locator(".ck-box").evaluateAll((boxes, area) => {
    return boxes.filter((element) => {
      const rect = element.getBoundingClientRect();
      return rect.right > area.x && rect.left < area.x + area.width && rect.bottom > area.y && rect.top < area.y + area.height;
    }).length;
  }, bubble!);
  expect(overlaps).toBe(0);
  await box.check();
  await expect(box).toBeChecked();
  await expect(syncStatus(page)).toHaveAttribute("data-pending", "0");
  await expect(page.getByTestId("checklist-print")).toBeEnabled();

  await capture(page, nav, "checklist");
}

// --- 2. Le rendu PDF de la checklist --------------------------------------------

/** Nombre de pages d'un PDF de Chromium (objets `/Type /Page`, `/Pages` exclu). */
export function pdfPageCount(pdf: Buffer): number {
  const text = pdf.toString("latin1");
  return (text.match(/\/Type\s*\/Page(?![A-Za-z])/g) ?? []).length;
}

export async function checklistPdf(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const byVekn = await vdbCatalog(api);
  const deck = await newFullDeck(api, byVekn, "Checklist PDF");
  // Des notes longues : la checklist en montre cinq lignes au plus, la feuille doit tenir sur une page.
  const notes = Array.from(
    { length: 14 },
    (_, index) => `Note ${index + 1} : jouer Blur et Pursuit avec prudence, garder Trophy: Domain pour la fin de partie.`,
  ).join("\n");
  await api.patch(`/decks/${deck}`, { notes }, 200);
  // Un libre dans un classeur, pour que une case « in-collection » figure aussi sur la feuille.
  const binder = await api.post<InventoryRead>(
    "/inventaires",
    { name: BINDER, kind: "binder", icon: "books", color: "green" },
    201,
  );
  await putStock(api, byVekn(100227), "EN", 1, binder.id);
  await openReady(nav, f, CATALOG_SIZE_WITH_EXPORTS);

  await goHash(page, `#/decks/${deckKey(deck)}/checklist`);
  await expect(page.getByTestId("deck-checklist-page")).toBeVisible();
  await expect(page.getByTestId("checklist-card")).toHaveCount(35);
  await expect(page.getByTestId("checklist-counts")).toContainText("Crypte : 13 cartes · Bibliothèque : 90 cartes");
  // Les notes du deck sont facultatives à l'impression (coupées, voire retirées si elles prennent trop de place) : rien n'est exigé d'elles.
  // 103 exemplaires sur les lignes de cartes ; les 3 cases d'exemple de la légende s'y ajoutent dans la feuille.
  await expect(page.getByTestId("checklist-card").locator(".ck-box")).toHaveCount(103);
  await expect(page.getByTestId("checklist-legend").locator(".ck-box")).toHaveCount(3);
  await capture(page, nav, "checklist-ecran");

  // L'impression : le média `print`, la page nommée `ck` (A4 portrait), une seule page pour ce deck.
  await expect(page.getByTestId("checklist-card").locator('.ck-box[data-state="in-collection"]')).toHaveCount(1);
  await expect(page.getByTestId("checklist-legend")).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByTestId("checklist-print")).toBeHidden();
  const pdf = await page.pdf({ format: "A4", preferCSSPageSize: true, printBackground: true });
  await expect(page.getByTestId("checklist-legend"), "la légende figure sur la feuille imprimée").toBeVisible();
  expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  expect(pdfPageCount(pdf), "pages du PDF de la checklist (35 lignes, 103 exemplaires)").toBe(1);
  // A4 portrait : 595 × 842 points.
  const box = /\/MediaBox\s*\[\s*0\s+0\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*\]/.exec(pdf.toString("latin1"));
  expect(box, "MediaBox du PDF").not.toBeNull();
  expect(Math.round(Number(box?.[1]))).toBe(595);
  expect(Math.round(Number(box?.[2]))).toBe(842);
  const dir = captureDir();
  if (dir) writeFileSync(path.join(dir, `${widthOf(nav)}-checklist.pdf`), pdf);
  await page.emulateMedia({ media: "screen" });
}

// --- 3. Le renommage des statuts ------------------------------------------------

export async function renamedStatuses(f: Fixtures, nav: Lot14Nav): Promise<void> {
  // Le statut est calculé (P11) : ce scénario ne monte aucun deck et ne clique aucune bascule ;
  // l'affichage de « Complet » est dans `completeWhenLegalWithoutProxy`.
  const { page, api } = f;
  await api.post("/decks", { name: "Deck en préparation e2e" }, 201);
  await openReady(nav, f);

  // Les onglets de la liste des decks, l'adresse gardant ses valeurs d'origine.
  await goToDecks(page, nav);
  const tabs = page.getByTestId("decks-filter");
  await expect(tabs.locator(".tab-option__label")).toHaveText(["Joués", "Complets", "En préparation", "Archivés", "Tous"]);
  await expect(page.getByText("Brouillons", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Actifs", { exact: true })).toHaveCount(0);
  const rows = page.getByTestId(nav.desktop ? "deck-select" : "deck-link");
  await tabs.getByText("Complets", { exact: true }).click();
  await expect(page).toHaveURL(/filtre=actifs/);
  await expect(rows).toHaveCount(0);
  await tabs.getByText("En préparation", { exact: true }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Deck en préparation e2e");
  await expect(rows.first()).toContainText("en préparation");
  await expect(page).toHaveURL(/filtre=brouillons/);
  await capture(page, nav, "onglets-statuts");

  // L'accueil : le compteur « en préparation » et la liste « Derniers modifiés » (D9).
  // D8 : « decks complets » n'a pas de case tant qu'aucun deck n'est complet.
  await page.getByTestId(nav.desktop ? "topnav-home" : "nav-home").click();
  await expect(page.getByTestId("home-decks")).toHaveCount(0);
  await expect(page.getByTestId("home-drafts")).toContainText("en préparation");
  await expect(page.getByTestId("home-drafts")).toContainText("1");
  await expect(page.getByText("brouillon", { exact: false })).toHaveCount(0);
  await expect(
    page.getByTestId("home-recent-modified").getByTestId("home-recent-row").filter({ hasText: "Deck en préparation e2e" }),
  ).toBeVisible();
  await page.getByTestId("home-drafts").click();
  await expect(page).toHaveURL(/filtre=brouillons/);

  // La page d'un deck : le badge de statut.
  await nav.openDeck(page, "Deck en préparation e2e");
  await expect(page.getByTestId("deck-status")).toHaveText("Deck en préparation");
  await expect(page.getByTestId("deck-status")).toHaveAttribute("data-status", "draft");
}

// --- 4. Le statut calculé (P11) ---------------------------------------------------

/** Remplace la réponse simulée de VDB pour le deck des cas difficiles (le back relit le fichier à chaque appel). */
function writeVdbStub(api: Api, body: unknown): void {
  const dir = `${api.dbFile}.vdb-stub`;
  const target = path.join(dir, `${VDB_DECK_ID}.json`);
  writeFileSync(`${target}.tmp`, JSON.stringify(body), "utf-8");
  renameSync(`${target}.tmp`, target);
}

const statusOf = async (api: Api, id: number) => (await api.get<DeckRead>(`/decks/${id}`)).status;
const totals = (deck: DeckRead, cardId: number) =>
  deck.cards
    .filter((line) => line.card_id === cardId)
    .reduce((sum, line) => ({ q: sum.q + line.quantity, p: sum.p + line.proxy_quantity }), { q: 0, p: 0 });

/**
 * Complet = légal le jour même et sans aucun proxy ; sinon En préparation. Un deck légal sans proxy
 * s'affiche Complet après synchronisation (page du deck, onglet « Complets »), un deck légal qui joue
 * un proxy reste En préparation, et un `{status: "active"}` envoyé à l'API n'y change rien.
 */
export async function completeWhenLegalWithoutProxy(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const byVekn = await vdbCatalog(api);
  const blur = 100227;
  // Le stock n'existe qu'une fois par carte (409 sinon) : le premier deck pose aussi les exemplaires
  // réels du second (tous, sauf le Blur en proxy), le second n'en ajoute pas.
  const complete = await newFullDeck(api, byVekn, "Deck complet e2e", {
    proxyOf: () => 0,
    extraFree: (vekn, quantity) => quantity - (vekn === blur ? 1 : 0),
  });
  const withProxy = await newFullDeck(api, byVekn, "Deck avec un proxy e2e", {
    proxyOf: (vekn) => (vekn === blur ? 1 : 0),
    stock: false,
  });
  expect(await statusOf(api, complete)).toBe("active");
  expect(await statusOf(api, withProxy)).toBe("draft");
  // Le statut demandé par l'API est sans effet : ni refus, ni changement.
  await api.patch(`/decks/${withProxy}`, { status: "active" }, 200);
  expect(await statusOf(api, withProxy)).toBe("draft");
  await api.patch(`/decks/${complete}`, { status: "draft" }, 200);
  expect(await statusOf(api, complete)).toBe("active");

  await openReady(nav, f, CATALOG_SIZE_WITH_EXPORTS);
  await goToDecks(page, nav);
  const rows = page.getByTestId(nav.desktop ? "deck-select" : "deck-link");
  const tabs = page.getByTestId("decks-filter");
  await tabs.getByText("Complets", { exact: true }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Deck complet e2e");
  await tabs.getByText("En préparation", { exact: true }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Deck avec un proxy e2e");

  await nav.openDeck(page, "Deck avec un proxy e2e");
  await expect(page.getByTestId("deck-status")).toHaveAttribute("data-status", "draft");
  await expect(page.getByTestId("deck-status")).toHaveText("Deck en préparation");
  await expect(page.getByTestId("deck-status-toggle")).toHaveCount(0);
  // P12 : tant qu'il joue un proxy, le deck montre la checklist et la mention « proxies autorisés ».
  await expect(page.getByTestId("deck-menu-collection")).toBeVisible();
  await expect(page.getByTestId("deck-proxy-allowed")).toBeVisible();
  await nav.openDeck(page, "Deck complet e2e");
  await expect(page.getByTestId("deck-status")).toHaveAttribute("data-status", "active");
  await expect(page.getByTestId("deck-status")).toHaveText("Deck complet");
  await expect(page.getByTestId("deck-status-toggle")).toHaveCount(0);
  // P12 : complet, il n'a plus ni bouton checklist ni mention « proxies autorisés » (le serveur a retiré l'autorisation au passage à Complet).
  await expect(page.getByTestId("deck-menu-collection")).toHaveCount(0);
  await expect(page.getByTestId("deck-proxy-allowed")).toHaveCount(0);
  expect((await api.get<DeckRead>(`/decks/${complete}`)).proxy_allowed).toBe(false);
  await capture(page, nav, "deck-complet");
}

/** « Prendre dans la collection » qui retire le dernier proxy d'un deck légal le fait passer Complet, après synchronisation. */
export async function takeStockMakesComplete(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, context, api } = f;
  const byVekn = await vdbCatalog(api);
  const blur = byVekn(100227);
  // Tout est réel sauf les deux Blur, en proxy ; deux Blur libres attendent dans « Non rangé ».
  const id = await newFullDeck(api, byVekn, "Dernier proxy e2e", {
    proxyOf: (vekn) => (vekn === 100227 ? 2 : 0),
    extraFree: (vekn) => (vekn === 100227 ? 2 : 0),
  });
  expect(await statusOf(api, id)).toBe("draft");
  await openReady(nav, f, CATALOG_SIZE_WITH_EXPORTS);

  await nav.openDeck(page, "Dernier proxy e2e");
  await expect(page.getByTestId("deck-status")).toHaveAttribute("data-status", "draft");
  await context.setOffline(true);
  await (await deckAction(page, "deck-take-stock")).click();
  const sheet = page.getByTestId("deck-take-stock-sheet");
  await sheet.getByTestId("stock-serve-take-all").click();
  await expect(sheet.getByTestId("stock-serve-summary")).toContainText("Plus aucun proxy à remplacer");
  await sheet.getByTestId("deck-take-stock-apply").click();
  await expect(sheet).toHaveCount(0);
  await context.setOffline(false);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");

  const after = await api.get<DeckRead>(`/decks/${id}`);
  expect(totals(after, blur.id)).toEqual({ q: 2, p: 0 });
  expect(after.status).toBe("active");
  await expect(page.getByTestId("deck-status")).toHaveAttribute("data-status", "active");
  await expect(page.getByTestId("deck-status")).toHaveText("Deck complet");
  // P12 : le dernier proxy a disparu, l'autorisation de proxy est retirée par le serveur ; la page
  // n'affiche plus ni la checklist ni la mention.
  expect(after.proxy_allowed).toBe(false);
  await expect(page.getByTestId("deck-menu-collection")).toHaveCount(0);
  await expect(page.getByTestId("deck-proxy-allowed")).toHaveCount(0);
}

/**
 * P12 (revu le 2026-12-12) : un deck illégal qui joue un seul proxy garde son autorisation quand on retire
 * la ligne en proxy, car le serveur ne la retire que si le deck passe En préparation -> Complet (légal et
 * sans proxy). Après synchronisation : toujours En préparation, case « Proxies autorisés » cochée, mention visible.
 */
export async function illegalDeckKeepsProxyPermission(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, context, api } = f;
  const awe = await cardInfo(api, CARDS.awe);
  const id = await newDeck(api, "Illégal à un proxy e2e", [{ card: awe, quantity: 1, proxy: 1 }]);
  expect(await statusOf(api, id)).toBe("draft");
  await openReady(nav, f);

  await nav.openDeck(page, "Illégal à un proxy e2e");
  await expect(page.getByTestId("deck-proxy-allowed")).toBeVisible();
  await context.setOffline(true);
  const line = page.locator(`[data-testid="deck-card"][data-card-id="${awe.id}"]`);
  // Le « − » du stepper, pas la poubelle de ligne du Lot 14b (« Retirer toute la ligne … du deck »).
  await line.getByRole("button", { name: /^Retirer (?!toute la ligne ).* du deck$/ }).click();
  await expect(line).toHaveCount(0);
  await context.setOffline(false);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");

  const after = await api.get<DeckRead>(`/decks/${id}`);
  expect(after.cards).toHaveLength(0);
  expect(after.status).toBe("draft");
  expect(after.proxy_allowed).toBe(true);
  await expect(page.getByTestId("deck-status")).toHaveAttribute("data-status", "draft");
  await expect(page.getByTestId("deck-proxy-allowed")).toBeVisible();
  await (await deckAction(page, "deck-edit")).click();
  await expect(page.getByTestId("deck-edit-proxy-allowed")).toBeChecked();
  await page.keyboard.press("Escape");
}

/**
 * Le deck des cas difficiles est importé avec toute la collection (aucun proxy, liste légale) : Complet.
 * La mise à jour depuis VDB (« après » sans Theo Bell, qui rendrait la crypte illégale) ajoute des
 * cartes sans stock, donc des proxies : le deck repasse En préparation.
 */
export async function refreshAddingProxyMakesPreparation(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const byVekn = await vdbCatalog(api);
  const theo = byVekn(101670);
  const cards = (JSON.parse(fixtureText("maj-avant-api.json")) as { cards: VdbCards }).cards;
  for (const [vekn, entry] of Object.entries(cards)) await putStock(api, byVekn(Number(vekn)), "EN", quantityOf(entry));

  await openReady(nav, f, CATALOG_SIZE_WITH_EXPORTS);
  const sheet = await openImportSheet(page, nav.desktop);
  await pasteIntoImport(sheet, fixtureText("maj-url.txt").trim());
  await sheet.getByTestId("deck-import-continue").click();
  const preview = page.getByTestId("deck-import-preview");
  await expect(preview.getByTestId("deck-import-name")).toHaveValue(VDB_DECK_NAME);
  await preview.getByTestId("stock-serve").getByTestId("stock-serve-take-all").click();
  await preview.getByTestId("deck-import-create").click();
  await expect(page.getByTestId("deck-page")).toBeVisible();
  await expectSynced(page);
  const imported = await deckNamed(api, VDB_DECK_NAME);
  expect(imported.cards.reduce((sum, line) => sum + line.proxy_quantity, 0)).toBe(0);
  expect(imported.status).toBe("active");
  await expect(page.getByTestId("deck-status")).toHaveAttribute("data-status", "active");
  await expect(page.getByTestId("deck-status")).toHaveText("Deck complet");

  const after = JSON.parse(fixtureText("maj-apres-api.json")) as { cards: VdbCards };
  delete after.cards[String(theo.vekn_id)];
  writeVdbStub(api, after);
  await page.reload();
  await expectSynced(page);
  await nav.openDeck(page, VDB_DECK_NAME);
  await (await deckAction(page, "deck-vdb-refresh")).click();
  const refresh = page.getByTestId("deck-refresh-sheet");
  await expect(refresh.getByTestId("deck-refresh-changes")).toBeVisible();
  // Rien n'est pris : les cartes qui entrent restent en proxy.
  await refresh.getByTestId("deck-refresh-apply").click();
  await expect(refresh).toHaveCount(0);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");

  const updated = await api.get<DeckRead>(`/decks/${imported.id}`);
  expect(updated.cards.reduce((sum, line) => sum + line.proxy_quantity, 0)).toBeGreaterThan(0);
  expect(updated.status).toBe("draft");
  await expect(page.getByTestId("deck-status")).toHaveAttribute("data-status", "draft");
  await expect(page.getByTestId("deck-status")).toHaveText("Deck en préparation");
}

// --- 5. L'icône ADV --------------------------------------------------------------

export async function advancedIconInDeck(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const byVekn = await vdbCatalog(api);
  // Les deux Count Germaine du deck : la version de base et la version advanced (même nom, groupe G4).
  const extra = JSON.parse(fixtureText("e2e-krcg-extra.json")) as Array<{
    id: number;
    printed_name: string;
    advanced: boolean;
  }>;
  const germaines = extra.filter((card) => card.printed_name === "Count Germaine");
  const advancedVekn = germaines.find((card) => card.advanced)?.id;
  const baseVekn = germaines.find((card) => !card.advanced)?.id;
  expect(advancedVekn, "Count Germaine advanced dans le catalogue de test").toBeDefined();
  expect(baseVekn, "Count Germaine de base dans le catalogue de test").toBeDefined();
  const advanced = byVekn(advancedVekn as number);
  const base = byVekn(baseVekn as number);
  await newFullDeck(api, byVekn, "Deck avec advanced");
  await openReady(nav, f, CATALOG_SIZE_WITH_EXPORTS);

  await nav.openDeck(page, "Deck avec advanced");
  const row = (id: number) => page.locator(`[data-testid="deck-card"][data-card-id="${id}"]`);
  await expect(row(advanced.id)).toBeVisible();
  await expect(row(advanced.id).getByTestId("deck-card-advanced")).toHaveCount(1);
  await expect(row(advanced.id).getByTestId("deck-card-advanced")).toBeVisible();
  await expect(row(base.id)).toBeVisible();
  await expect(row(base.id).getByTestId("deck-card-advanced")).toHaveCount(0);
  // Aucun autre vampire du deck n'est advanced.
  await expect(page.getByTestId("deck-card-advanced")).toHaveCount(1);
}
