import { expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";
import {
  CARDS,
  cardInfo,
  expectCatalogDownloaded,
  expectPending,
  expectSynced,
  openDeckCardDetail,
  readOutbox,
  recordSyncRequests,
  stockEntry,
  syncStatus,
  type DeckRead,
} from "./app";
import type { Api } from "./backend";
import type { Lot14Nav } from "./lot14";
import { waitForServiceWorkerControlAt } from "./play";

/**
 * Scénarios de bout en bout du Lot 18 (E1, `docs/lots/18-impression-proxy/plan.md`), écrits une fois
 * pour les deux largeurs et appelés par `tests/e2e-real/lot18-reprint.spec.ts` (390 px) et
 * `tests/e2e-desktop-real/lot18-reprint.spec.ts` (1440 px), contre le VRAI back :
 *
 * - `proxyToOtherPrinting` : des proxies changent en partie d'extension et de langue (en ligne), la
 *   ligne d'origine garde le reste ; le rechargement relit le serveur ; panneau capturé, sans débordement ;
 * - `proxyMergedIntoOwnedLine` : des proxies fusionnent dans une ligne qui a des possédés (part choisie,
 *   séparation possédés / proxies gardée) ;
 * - `ownedToUnsortedWhole` : tous les possédés vers une impression de « Non rangé » (D2, D5, D6) ;
 * - `ownedWithTransfer` : D10, des exemplaires pris dans un classeur choisi, hors ligne puis rejeu ;
 * - `reprintOffline` : D4, un changement saisi hors ligne, visible dans la projection et dans
 *   Synchronisation, rejoué au retour du réseau ;
 * - `refusedReplayKeepsLine` : un rejeu refusé (libres pris ailleurs) laisse la ligne intacte ;
 * - `lockedDeckHasNoButton` : pas de bouton sur un deck archivé.
 *
 * Quand `E2E_CAPTURE_DIR` est posé, les scénarios y enregistrent des captures du panneau (sans incidence
 * sur les assertions) ; sans lui, `capture` ne fait rien.
 */

interface Fixtures {
  page: Page;
  context: BrowserContext;
  api: Api;
}

interface InventoryRead {
  id: number;
  name: string;
  kind: string;
}

interface StockRow {
  card_id: number;
  language_code: string;
  card_set_id: number;
  quantity_owned: number;
  inventory_id: number;
}

interface CardRef {
  id: number;
  latest_card_set_id: number;
  card_set_ids: number[];
}

// --- Outils ------------------------------------------------------------------

async function capture(target: Page | Locator, nav: Lot14Nav, name: string): Promise<void> {
  const dir = process.env.E2E_CAPTURE_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await target.screenshot({ path: path.join(dir, `${nav.desktop ? "1440" : "390"}-${name}.png`) });
}

/** Le document ne défile pas en largeur : sa largeur de défilement est celle de la fenêtre. */
async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const sizes = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
    bodyScroll: document.body.scrollWidth,
  }));
  expect(sizes.scroll, "largeur de défilement du document").toBe(sizes.inner);
  expect(sizes.bodyScroll, "largeur de défilement du corps").toBeLessThanOrEqual(sizes.inner);
}

/** Centre le panneau dans la fenêtre : au mobile, la pilule « Ajouter des cartes » et la barre d'onglets en masquent le bas sinon. */
const centerPanel = (panel: Locator) => panel.evaluate((node) => node.scrollIntoView({ block: "center" }));

/** Le panneau tient dans la fenêtre : aucun de ses bords ne sort, ni lui ni ses enfants. */
async function expectPanelInsideViewport(panel: Locator): Promise<void> {
  const outside = await panel.evaluate((node) => {
    const width = window.innerWidth;
    const bad: string[] = [];
    for (const child of [node, ...Array.from(node.querySelectorAll<HTMLElement>("*"))]) {
      const box = child.getBoundingClientRect();
      if (box.width > 0 && (box.left < -0.5 || box.right > width + 0.5)) {
        bad.push(`${child.tagName.toLowerCase()}[${child.getAttribute("data-testid") ?? ""}] ${Math.round(box.left)}..${Math.round(box.right)}`);
      }
    }
    return bad;
  });
  expect(outside, "éléments du panneau hors de la fenêtre").toEqual([]);
}

async function putStock(
  api: Api,
  card: CardRef,
  language: string,
  quantity: number,
  options: { cardSetId?: number; inventoryId?: number } = {},
): Promise<void> {
  await api.post(
    "/stock",
    {
      card_id: card.id,
      language_code: language,
      card_set_id: options.cardSetId ?? card.latest_card_set_id,
      quantity_owned: quantity,
      ...(options.inventoryId === undefined ? {} : { inventory: { inventory_id: options.inventoryId } }),
    },
    201,
  );
}

const stockRows = (api: Api) => api.get<StockRow[]>("/stock");
const unsortedOf = async (api: Api) =>
  (await api.get<InventoryRead[]>("/inventaires")).find((inventory) => inventory.kind === "unsorted") as InventoryRead;

const quantityIn = (rows: StockRow[], card: number, language: string, setId: number, inventoryId: number) =>
  rows.find(
    (row) =>
      row.card_id === card &&
      row.language_code === language &&
      row.card_set_id === setId &&
      row.inventory_id === inventoryId,
  )?.quantity_owned;

const lineOf = (deck: DeckRead, card: number, language: string, setId: number) =>
  deck.cards.find((line) => line.card_id === card && line.language_code === language && line.card_set_id === setId);

async function deckNamed(api: Api, name: string): Promise<DeckRead> {
  const decks = await api.get<Array<{ id: number; name: string }>>("/decks?state=all&limit=200");
  const found = decks.filter((deck) => deck.name === name);
  expect(found, `deck « ${name} » au serveur`).toHaveLength(1);
  return api.get<DeckRead>(`/decks/${found[0].id}`);
}

async function addLine(api: Api, deckId: number, card: CardRef, setId: number, quantity: number, proxy: number, language = "EN") {
  await api.post(
    `/decks/${deckId}/cartes`,
    { card_id: card.id, language_code: language, card_set_id: setId, quantity, proxy_quantity: proxy },
    201,
  );
}

/** Awe et l'une de ses extensions plus anciennes que celle de la ligne de départ. */
async function aweWithOlderSet(api: Api): Promise<{ awe: CardRef; older: number }> {
  const awe = await cardInfo(api, CARDS.awe);
  const older = awe.card_set_ids.find((id) => id !== awe.latest_card_set_id);
  expect(older, "Awe doit avoir au moins deux impressions dans l'échantillon").toBeDefined();
  return { awe, older: older as number };
}

/** Catalogue téléchargé, file vide, page contrôlée par le service worker (rechargement hors ligne possible). */
async function openReady(nav: Lot14Nav, { page }: Fixtures): Promise<void> {
  await nav.open(page);
  await expectCatalogDownloaded(page, 10);
  await expectSynced(page);
  await waitForServiceWorkerControlAt(page, nav.desktop);
  await expectCatalogDownloaded(page, 10);
  await expectSynced(page);
}

const detailLine = (page: Page, cardId: number, language: string, setId: number): Locator =>
  page.locator(
    `[data-testid="deck-card-line"][data-card-id="${cardId}"][data-language="${language}"][data-card-set-id="${setId}"]`,
  );

/** Ouvre le détail de la carte puis le contrôle de la ligne, et attend le panneau (le tableau peut se remonter). */
async function openPanel(page: Page, cardId: number, language: string, setId: number): Promise<Locator> {
  await openDeckCardDetail(page, cardId);
  const line = detailLine(page, cardId, language, setId);
  const panel = line.getByTestId("deck-card-reprint-panel");
  await expect(async () => {
    await expect(line).toBeVisible();
    if ((await panel.count()) === 0) await line.getByTestId("deck-card-reprint-toggle").click();
    await expect(panel).toBeVisible({ timeout: 1_500 });
    // Les choix se lisent en direct : on attend la fin de « Lecture des impressions… ».
    await expect(panel.getByTestId("deck-card-reprint-status")).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  return panel;
}

/** Choisit une autre impression d'une part en proxy : l'extension, puis la langue (la dernière proposée). */
async function pickOther(panel: Locator, setId: number, language?: string): Promise<string> {
  await panel.getByTestId("deck-card-reprint-extension").selectOption(String(setId));
  const select = panel.getByTestId("deck-card-reprint-language");
  await expect(select).toBeEnabled();
  if (language) {
    await select.selectOption(language);
    return language;
  }
  const options = await select.locator("option").evaluateAll((nodes) => nodes.map((node) => (node as HTMLOptionElement).value));
  const last = options[options.length - 1];
  await select.selectOption(last);
  return last;
}

const countOf = (panel: Locator) => panel.getByTestId("deck-card-reprint-count");

async function submit(panel: Locator): Promise<void> {
  await expect(panel.getByTestId("deck-card-reprint-status")).toHaveAttribute("data-ready", "true");
  await panel.getByTestId("deck-card-reprint-submit").click();
  await expect(panel).toHaveCount(0);
}

const cardRow = (page: Page, cardId: number) => page.locator(`[data-testid="deck-card"][data-card-id="${cardId}"]`);

// --- 1. Des proxies changent en partie, en ligne ------------------------------

export async function proxyToOtherPrinting(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const { awe, older } = await aweWithOlderSet(api);
  const deck = await api.post<{ id: number }>("/decks", { name: "Proxies changés", proxy_allowed: true }, 201);
  await addLine(api, deck.id, awe, awe.latest_card_set_id, 3, 3);

  await openReady(nav, f);
  await nav.openDeck(page, "Proxies changés");
  await expect(cardRow(page, awe.id)).toHaveAttribute("data-quantity", "3");
  const panel = await openPanel(page, awe.id, "EN", awe.latest_card_set_id);

  // Une seule part (les proxies) : pas de choix de la part ; rien n'est valide avant le choix de l'impression.
  await expect(panel.getByTestId("deck-card-reprint-part")).toHaveCount(0);
  await expect(panel.getByTestId("deck-card-reprint-submit")).toBeDisabled();
  await expect(panel.getByTestId("deck-card-reprint-status")).toHaveAttribute("data-ready", "false");
  const language = await pickOther(panel, older);
  await expect(countOf(panel)).toHaveText("1");
  await expect(panel.getByTestId("deck-card-reprint-plus")).toBeEnabled();
  await expect(panel.getByTestId("deck-card-reprint-status")).toContainText("1 proxy passe en");

  // Rendu : le panneau ouvert ne déborde pas, aux deux largeurs.
  await centerPanel(panel);
  await expectNoHorizontalOverflow(page);
  await expectPanelInsideViewport(panel);
  await capture(page, nav, "reprint-panneau-proxies");

  await submit(panel);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");

  // Le serveur : la ligne d'origine garde deux proxies, la nouvelle impression en a un.
  const after = await deckNamed(api, "Proxies changés");
  expect(after.cards).toHaveLength(2);
  expect(lineOf(after, awe.id, "EN", awe.latest_card_set_id)).toMatchObject({ quantity: 2, proxy_quantity: 2 });
  expect(lineOf(after, awe.id, language, older)).toMatchObject({ quantity: 1, proxy_quantity: 1 });
  expect((await stockRows(api)).length).toBe(0); // aucune écriture dans la collection

  // Après rechargement, l'écran vient du serveur : deux lignes, les mêmes effectifs.
  await page.reload();
  await expectSynced(page);
  await nav.openDeck(page, "Proxies changés");
  await expect(cardRow(page, awe.id)).toHaveAttribute("data-quantity", "3");
  await openDeckCardDetail(page, awe.id);
  await expect(page.getByTestId("deck-card-line")).toHaveCount(2);
  await expect(detailLine(page, awe.id, "EN", awe.latest_card_set_id)).toHaveAttribute("data-quantity", "2");
  await expect(detailLine(page, awe.id, "EN", awe.latest_card_set_id)).toHaveAttribute("data-proxy-quantity", "2");
  await expect(detailLine(page, awe.id, language, older)).toHaveAttribute("data-quantity", "1");
  await expect(detailLine(page, awe.id, language, older)).toHaveAttribute("data-proxy-quantity", "1");
}

// --- 2. Des proxies fusionnent dans une ligne qui a des possédés ---------------

export async function proxyMergedIntoOwnedLine(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const { awe, older } = await aweWithOlderSet(api);
  const deck = await api.post<{ id: number }>("/decks", { name: "Fusion des proxies", proxy_allowed: true }, 201);
  // Origine : 3 EN dans l'extension récente, dont 1 possédé et 2 proxies. Cible : 2 possédés d'une autre extension.
  await putStock(api, awe, "EN", 1);
  await putStock(api, awe, "EN", 2, { cardSetId: older });
  await addLine(api, deck.id, awe, awe.latest_card_set_id, 3, 2);
  await addLine(api, deck.id, awe, older, 2, 0);

  await openReady(nav, f);
  await nav.openDeck(page, "Fusion des proxies");
  await expect(cardRow(page, awe.id)).toHaveAttribute("data-quantity", "5");
  const panel = await openPanel(page, awe.id, "EN", awe.latest_card_set_id);

  // La ligne d'origine a les deux parts : l'écran demande laquelle, et rien n'est valide avant.
  await expect(panel.getByTestId("deck-card-reprint-part")).toHaveCount(2);
  await expect(panel.getByTestId("deck-card-reprint-status")).toHaveAttribute("data-ready", "false");
  await panel.getByTestId("deck-card-reprint-part").and(panel.locator('[data-part="proxy"]')).click();
  await pickOther(panel, older, "EN");
  await panel.getByTestId("deck-card-reprint-plus").click();
  await expect(countOf(panel)).toHaveText("2");
  await submit(panel);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");

  const after = await deckNamed(api, "Fusion des proxies");
  expect(after.cards).toHaveLength(2);
  // Origine : plus de proxy, son possédé reste. Cible : possédés (2) et proxies (2) séparés.
  expect(lineOf(after, awe.id, "EN", awe.latest_card_set_id)).toMatchObject({ quantity: 1, proxy_quantity: 0 });
  expect(lineOf(after, awe.id, "EN", older)).toMatchObject({ quantity: 4, proxy_quantity: 2 });
  const rows = await stockRows(api);
  expect(rows).toHaveLength(2); // la collection n'a pas bougé
  const unsorted = await unsortedOf(api);
  expect(quantityIn(rows, awe.id, "EN", older, unsorted.id)).toBe(2);

  await openDeckCardDetail(page, awe.id);
  const merged = detailLine(page, awe.id, "EN", older);
  await expect(merged).toHaveAttribute("data-quantity", "4");
  await expect(merged).toHaveAttribute("data-proxy-quantity", "2");
  await expect(merged.locator('[data-testid="deck-card-line-part"][data-part="owned"]')).toHaveAttribute("data-count", "2");
  await expect(merged.locator('[data-testid="deck-card-line-part"][data-part="proxy"]')).toHaveAttribute("data-count", "2");
  await expect(detailLine(page, awe.id, "EN", awe.latest_card_set_id)).toHaveAttribute("data-proxy-quantity", "0");
}

// --- 3. Tous les possédés vers une impression de « Non rangé » ----------------

export async function ownedToUnsortedWhole(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const { awe, older } = await aweWithOlderSet(api);
  const unsorted = await unsortedOf(api);
  const deck = await api.post<{ id: number }>("/decks", { name: "Possédés changés", proxy_allowed: false }, 201);
  await putStock(api, awe, "EN", 2); // jouées par le deck
  await putStock(api, awe, "EN", 2, { cardSetId: older }); // libres
  await addLine(api, deck.id, awe, awe.latest_card_set_id, 2, 0);

  await openReady(nav, f);
  await nav.openDeck(page, "Possédés changés");
  await expect(cardRow(page, awe.id)).toHaveAttribute("data-quantity", "2");
  const panel = await openPanel(page, awe.id, "EN", awe.latest_card_set_id);

  // Une part possédée seulement : « En collection » propose l'impression qui a des libres, pas celle de la ligne.
  await expect(panel.getByTestId("deck-card-reprint-part")).toHaveCount(0);
  await expect(panel.getByTestId("deck-card-reprint-extension")).toHaveCount(0);
  const owned = panel.getByTestId("deck-card-reprint-owned");
  await expect(owned).toHaveCount(1);
  await expect(owned).toHaveAttribute("data-card-set-id", String(older));
  await expect(owned).toHaveAttribute("data-free", "2");
  await owned.click();
  await expect(owned).toHaveAttribute("aria-pressed", "true");
  // Le stepper se borne aux libres (2) ; le rangement du deck couvre tout : aucun transfert à choisir.
  await panel.getByTestId("deck-card-reprint-plus").click();
  await expect(countOf(panel)).toHaveText("2");
  await expect(panel.getByTestId("deck-card-reprint-plus")).toBeDisabled();
  await expect(panel.getByTestId("deck-card-reprint-sources")).toHaveCount(0);
  await centerPanel(panel);
  await expectNoHorizontalOverflow(page);
  await expectPanelInsideViewport(panel);
  await capture(page, nav, "reprint-panneau-possedes");
  await submit(panel);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");

  const after = await deckNamed(api, "Possédés changés");
  expect(after.cards).toHaveLength(1); // la ligne d'origine disparaît
  expect(lineOf(after, awe.id, "EN", older)).toMatchObject({ quantity: 2, proxy_quantity: 0 });
  const rows = await stockRows(api);
  expect(rows).toHaveLength(2);
  expect(quantityIn(rows, awe.id, "EN", awe.latest_card_set_id, unsorted.id)).toBe(2);
  expect(quantityIn(rows, awe.id, "EN", older, unsorted.id)).toBe(2);

  // La Collection (« Non rangé ») : les exemplaires de l'ancienne impression sont de nouveau libres, ceux de la nouvelle sont joués.
  await nav.goToStock(page);
  await page.evaluate((target) => {
    window.location.hash = target;
  }, `/collection?rangement=${unsorted.id}`);
  const sets = await api.get<Array<{ id: number; abbrev: string; full_name: string | null }>>("/extensions");
  const label = (id: number) => {
    const set = sets.find((item) => item.id === id) as { abbrev: string; full_name: string | null };
    // Le tableau du bureau n'écrit que l'abréviation de l'extension ; la liste du mobile, son nom complet.
    return nav.desktop || !set.full_name ? set.abbrev : `${set.abbrev} — ${set.full_name}`;
  };
  const freed = stockEntry(page, awe.id, "EN", label(awe.latest_card_set_id));
  const played = stockEntry(page, awe.id, "EN", label(older));
  await expect(freed).toHaveCount(1);
  await expect(played).toHaveCount(1);
  await expect(freed).not.toContainText("libre");
  await expect(played).toContainText("aucun libre sur 2");
}

// --- 4. Des possédés avec transfert depuis un rangement choisi (D10), hors ligne

export async function ownedWithTransfer(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, context, api } = f;
  const syncCalls = recordSyncRequests(page);
  const { awe, older } = await aweWithOlderSet(api);
  const unsorted = await unsortedOf(api);
  const binder = await api.post<InventoryRead>(
    "/inventaires",
    { name: "Classeur Toreador", kind: "binder", icon: "books", color: "green" },
    201,
  );
  const deck = await api.post<{ id: number }>("/decks", { name: "Possédés transférés", proxy_allowed: false }, 201);
  await putStock(api, awe, "EN", 2); // jouées par le deck
  await putStock(api, awe, "EN", 1, { cardSetId: older }); // « Non rangé » : 1 libre de l'impression visée
  await putStock(api, awe, "EN", 2, { cardSetId: older, inventoryId: binder.id }); // classeur : 2 libres
  await addLine(api, deck.id, awe, awe.latest_card_set_id, 2, 0);

  await openReady(nav, f);
  await context.setOffline(true);
  await nav.openDeck(page, "Possédés transférés");
  await expect(cardRow(page, awe.id)).toHaveAttribute("data-quantity", "2");
  const panel = await openPanel(page, awe.id, "EN", awe.latest_card_set_id);

  const owned = panel.getByTestId("deck-card-reprint-owned");
  await expect(owned).toHaveAttribute("data-free", "3"); // 1 + 2, tous rangements
  await owned.click();
  await panel.getByTestId("deck-card-reprint-plus").click();
  await expect(countOf(panel)).toHaveText("2");

  // « Non rangé » n'en couvre qu'un : un exemplaire manque, la validation attend le choix du rangement.
  const sources = panel.getByTestId("deck-card-reprint-sources");
  await expect(sources).toBeVisible();
  const source = sources.getByTestId("deck-card-reprint-source");
  await expect(source).toHaveCount(1);
  await expect(source).toContainText("Classeur Toreador");
  await expect(source).toContainText("2 libres");
  await expect(panel.getByTestId("deck-card-reprint-status")).toContainText("Il manque 1 exemplaire");
  await expect(panel.getByTestId("deck-card-reprint-status")).toHaveAttribute("data-ready", "false");
  await expect(panel.getByTestId("deck-card-reprint-submit")).toBeDisabled();
  await centerPanel(panel);
  await expectNoHorizontalOverflow(page);
  await expectPanelInsideViewport(panel);
  await capture(page, nav, "reprint-panneau-transfert");

  await source.getByTestId("deck-card-reprint-source-plus").click();
  await expect(source.getByTestId("deck-card-reprint-source-count")).toHaveText("1");
  await expect(source.getByTestId("deck-card-reprint-source-plus")).toBeDisabled(); // le besoin est couvert
  await expect(panel.getByTestId("deck-card-reprint-status")).toHaveAttribute("data-ready", "true");
  await expect(panel.getByTestId("deck-card-reprint-status")).toContainText("1 de Classeur Toreador transférés");
  await expect(panel.getByTestId("deck-card-reprint-submit")).toBeEnabled();
  await submit(panel);

  // La file : le transfert, puis le changement, dans cet ordre ; rien n'est parti.
  const expectedTypes = ["stock.transfer", "deck_card.reprint"];
  await expectPending(page, expectedTypes.length);
  expect((await readOutbox(page)).map((row) => row.type)).toEqual(expectedTypes);
  expect(syncCalls).toHaveLength(0);
  await expect(detailLine(page, awe.id, "EN", older)).toHaveAttribute("data-quantity", "2");
  await expect(detailLine(page, awe.id, "EN", awe.latest_card_set_id)).toHaveCount(0);

  await context.setOffline(false);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  expect(syncCalls).toHaveLength(1);
  expect(syncCalls[0].operations.map((entry) => entry.type)).toEqual(expectedTypes);

  const after = await deckNamed(api, "Possédés transférés");
  expect(after.cards).toHaveLength(1);
  expect(lineOf(after, awe.id, "EN", older)).toMatchObject({ quantity: 2, proxy_quantity: 0 });
  const rows = await stockRows(api);
  expect(quantityIn(rows, awe.id, "EN", older, unsorted.id)).toBe(2); // le sien plus celui du classeur
  expect(quantityIn(rows, awe.id, "EN", older, binder.id)).toBe(1); // le classeur a perdu un exemplaire
  expect(quantityIn(rows, awe.id, "EN", awe.latest_card_set_id, unsorted.id)).toBe(2); // libérés, de nouveau libres

  // Le classeur, à l'écran : un exemplaire de moins, le deck les joue ailleurs (« Non rangé »).
  await nav.goToStock(page);
  await page.evaluate((target) => {
    window.location.hash = target;
  }, `/collection?rangement=${binder.id}`);
  await expect(page.getByTestId("stock-entry")).toHaveCount(1);
  await expect(page.getByTestId("stock-entry-quantity")).toHaveText("1");
}

// --- 5. Un changement saisi hors ligne : projection, Synchronisation, rejeu ---

export async function reprintOffline(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, context, api } = f;
  const syncCalls = recordSyncRequests(page);
  const { awe, older } = await aweWithOlderSet(api);
  const deck = await api.post<{ id: number }>("/decks", { name: "Changement hors ligne", proxy_allowed: true }, 201);
  await addLine(api, deck.id, awe, awe.latest_card_set_id, 2, 2);

  await openReady(nav, f);
  await context.setOffline(true);
  await nav.openDeck(page, "Changement hors ligne");
  await expect(cardRow(page, awe.id)).toHaveAttribute("data-quantity", "2");
  const panel = await openPanel(page, awe.id, "EN", awe.latest_card_set_id);
  const language = await pickOther(panel, older);
  await submit(panel);

  // La projection : deux lignes tout de suite, la nouvelle marquée « en attente de synchronisation ».
  await expectPending(page, 1);
  expect((await readOutbox(page)).map((row) => row.type)).toEqual(["deck_card.reprint"]);
  expect(syncCalls).toHaveLength(0);
  await expect(detailLine(page, awe.id, "EN", awe.latest_card_set_id)).toHaveAttribute("data-quantity", "1");
  await expect(detailLine(page, awe.id, language, older)).toHaveAttribute("data-quantity", "1");
  await expect(detailLine(page, awe.id, language, older)).toHaveAttribute("data-proxy-quantity", "1");
  await expect(detailLine(page, awe.id, language, older)).toHaveAttribute("data-pending", "true");

  // L'écran Synchronisation le dit avec ses mots.
  await nav.goToSync(page);
  const pending = page.getByTestId("pending-operation");
  await expect(pending).toHaveCount(1);
  await expect(pending).toContainText("changement d'impression");
  await expect(pending).toContainText("Awe");
  await expect(pending).toContainText("1 proxy");

  // Le rechargement hors ligne garde la file et la projection.
  await page.reload();
  await expect(syncStatus(page)).toHaveAttribute("data-state", "offline");
  await expectPending(page, 1);
  await nav.openDeck(page, "Changement hors ligne");
  await openDeckCardDetail(page, awe.id);
  await expect(page.getByTestId("deck-card-line")).toHaveCount(2);
  await expect(detailLine(page, awe.id, language, older)).toHaveAttribute("data-quantity", "1");

  // Le retour du réseau : un seul lot, appliqué.
  await context.setOffline(false);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  await expect(page.getByTestId("rejected-operations")).toHaveCount(0);
  expect(syncCalls).toHaveLength(1);
  expect(syncCalls[0].operations.map((entry) => entry.type)).toEqual(["deck_card.reprint"]);
  const after = await deckNamed(api, "Changement hors ligne");
  expect(lineOf(after, awe.id, "EN", awe.latest_card_set_id)).toMatchObject({ quantity: 1, proxy_quantity: 1 });
  expect(lineOf(after, awe.id, language, older)).toMatchObject({ quantity: 1, proxy_quantity: 1 });
  await expect(detailLine(page, awe.id, language, older)).toHaveAttribute("data-pending", "false");
}

// --- 6. Un rejeu refusé : la ligne d'origine revient intacte --------------------

export async function refusedReplayKeepsLine(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, context, api } = f;
  const syncCalls = recordSyncRequests(page);
  const { awe, older } = await aweWithOlderSet(api);
  const unsorted = await unsortedOf(api);
  const deck = await api.post<{ id: number }>("/decks", { name: "Changement refusé", proxy_allowed: false }, 201);
  await putStock(api, awe, "EN", 2); // jouées par le deck
  await putStock(api, awe, "EN", 2, { cardSetId: older }); // libres, pour l'instant
  await addLine(api, deck.id, awe, awe.latest_card_set_id, 2, 0);

  await openReady(nav, f);
  await context.setOffline(true);
  await nav.openDeck(page, "Changement refusé");
  await expect(cardRow(page, awe.id)).toHaveAttribute("data-quantity", "2");
  const panel = await openPanel(page, awe.id, "EN", awe.latest_card_set_id);
  await panel.getByTestId("deck-card-reprint-owned").click();
  await panel.getByTestId("deck-card-reprint-plus").click();
  await expect(countOf(panel)).toHaveText("2");
  await submit(panel);
  await expectPending(page, 1);
  expect((await readOutbox(page)).map((row) => row.type)).toEqual(["deck_card.reprint"]);
  await expect(detailLine(page, awe.id, "EN", awe.latest_card_set_id)).toHaveCount(0); // la projection a déjà tout changé

  // Pendant ce temps, un autre client (l'API) joue les deux exemplaires libres dans un autre deck.
  const other = await api.post<{ id: number }>("/decks", { name: "Concurrent" }, 201);
  await addLine(api, other.id, awe, older, 2, 0);

  await context.setOffline(false);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "1");
  await expect(syncStatus(page)).toHaveAttribute("data-pending", "0");
  expect(syncCalls).toHaveLength(1);
  expect(syncCalls[0].operations.map((entry) => entry.type)).toEqual(["deck_card.reprint"]);

  // Rien n'est perdu : le serveur a gardé la ligne d'origine, le concurrent a ses exemplaires, la collection est intacte.
  const after = await api.get<DeckRead>(`/decks/${deck.id}`);
  expect(after.cards).toHaveLength(1);
  expect(after.cards[0]).toMatchObject({ card_id: awe.id, card_set_id: awe.latest_card_set_id, quantity: 2, proxy_quantity: 0 });
  const concurrent = await api.get<DeckRead>(`/decks/${other.id}`);
  expect(concurrent.cards[0]).toMatchObject({ card_set_id: older, quantity: 2, proxy_quantity: 0 });
  const rows = await stockRows(api);
  expect(rows).toHaveLength(2);
  expect(quantityIn(rows, awe.id, "EN", awe.latest_card_set_id, unsorted.id)).toBe(2);
  expect(quantityIn(rows, awe.id, "EN", older, unsorted.id)).toBe(2);

  // Le refus se lit dans Synchronisation, avec le libellé du changement d'impression.
  await nav.goToSync(page);
  const rejected = page.getByTestId("rejected-operation");
  await expect(rejected).toHaveCount(1);
  await expect(rejected.first()).toContainText("changement d'impression");
  await expect(rejected.first().getByTestId("rejected-description")).toContainText("Awe");

  // L'écran suit le serveur : la ligne d'origine est revenue, rien ne reste sous l'autre impression.
  await nav.openDeck(page, "Changement refusé");
  await openDeckCardDetail(page, awe.id);
  await expect(page.getByTestId("deck-card-line")).toHaveCount(1);
  await expect(detailLine(page, awe.id, "EN", awe.latest_card_set_id)).toHaveAttribute("data-quantity", "2");
  await expect(detailLine(page, awe.id, "EN", older)).toHaveCount(0);
}

// --- 7. Un deck archivé n'a pas le bouton -----------------------------------------

export async function lockedDeckHasNoButton(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const { awe } = await aweWithOlderSet(api);
  const deck = await api.post<{ id: number }>("/decks", { name: "Deck archivé", proxy_allowed: true }, 201);
  await addLine(api, deck.id, awe, awe.latest_card_set_id, 2, 2);
  const live = await api.post<{ id: number }>("/decks", { name: "Deck vivant", proxy_allowed: true }, 201);
  await addLine(api, live.id, awe, awe.latest_card_set_id, 2, 2);
  await api.patch(`/decks/${deck.id}`, { archived: true }, 200);

  await openReady(nav, f);
  // Témoin : le deck vivant a bien le bouton (sinon l'absence ne prouve rien).
  await nav.openDeck(page, "Deck vivant");
  await expect(page.getByTestId("deck-menu-collection")).toBeVisible();
  await openDeckCardDetail(page, awe.id);
  await expect(detailLine(page, awe.id, "EN", awe.latest_card_set_id).getByTestId("deck-card-reprint-toggle")).toBeVisible();

  await page.evaluate((target) => {
    window.location.hash = target;
  }, `#/decks/id:${deck.id}`);
  await expect(page.getByTestId("deck-page")).toBeVisible();
  await expect(cardRow(page, awe.id)).toHaveAttribute("data-quantity", "2");
  // D17 : un deck archivé ne s'assemble plus, pas de bouton « Checklist d'assemblage ».
  await expect(page.getByTestId("deck-menu-collection")).toHaveCount(0);
  await openDeckCardDetail(page, awe.id);
  await expect(detailLine(page, awe.id, "EN", awe.latest_card_set_id)).toBeVisible();
  await expect(page.getByTestId("deck-card-reprint-toggle")).toHaveCount(0);
  await expect(page.getByTestId("deck-card-detail-remove")).toHaveCount(0); // même verrou que le retrait
}
