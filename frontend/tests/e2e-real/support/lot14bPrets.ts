import { expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import {
  CARDS,
  cardInfo,
  chooseLanguage,
  expectCatalogDownloaded,
  expectPending,
  expectSynced,
  openDeckCardDetail,
  readOutbox,
  recordSyncRequests,
  syncStatus,
  type DeckRead,
} from "./app";
import type { Api } from "./backend";
import type { Lot14Nav } from "./lot14";
import { newFullDeck, vdbCatalog } from "./lot17";
import { chooseDeck, goToGamesAt, localDay, waitForServiceWorkerControlAt } from "./play";
import { deckAction } from "./deckMenu";

/**
 * Scénarios de bout en bout du Lot 14b, prêts de cartes (E1, `docs/lots/14b-prets/plan.md`), écrits
 * une fois pour les deux largeurs et appelés par `tests/e2e-real/lot14b-prets.spec.ts` (390 px) et
 * `tests/e2e-desktop-real/lot14b-prets.spec.ts` (1440 px), contre le VRAI back :
 *
 * - `lendFromInventory` : prêt depuis un rangement, retour partiel puis complet, le prêt clos quitte
 *   « Mes prêts » et entre au journal ;
 * - `lendFromDeck` : prêt depuis un deck (icône, mention), ligne baissée sous ses prêtés (D14) ;
 * - `grandPrixLentDeck` : partie de Grand Prix refusée tant qu'une carte du deck est prêtée (D12),
 *   acceptée après le retour ;
 * - `grandPrixProxyDeck` : partie de Grand Prix refusée pour un deck qui joue des proxies (D20),
 *   acceptée quand des cartes empruntées les remplacent, tournoi terminé non contrôlé (D22) ;
 * - `borrowedCompletesDeck` : D21, un emprunt rend le deck « Complet » et lui retire l'autorisation de
 *   proxy, « Rendre » depuis la ligne du deck la rend ;
 * - `borrowedServesDeck` : emprunt sans deck (D7, D13), mis dans un deck, phrase « le deck … retrouve
 *   N proxy(s) » au retour et à la suppression ;
 * - `borrowedByPickerThenStock` : v2.5.1, D24, une carte empruntée entre dans un deck par le picker,
 *   puis une seconde par « Prendre dans la collection » ;
 * - `borrowedIntoCompleteDeck` : D30 et D31, le `+` d'un deck « Complet » fait choisir, la carte
 *   empruntée y entre et le deck reste sans autorisation de proxy ;
 * - `borrowedLeavesDeck` : « − » d'une ligne toute empruntée qui échange une carte contre un proxy (D23),
 *   puis poubelle de la ligne, avis en tête (C23) ;
 * - `borrowedLastOneSwaps` : « − » à 1 sur une ligne empruntée, échange puis retrait de la ligne (Q6) ;
 * - `borrowedSwapRestoresAuthorization` : deck « Complet » par un emprunt, l'échange le remet « En préparation »
 *   et rend l'autorisation (D21, D23) ;
 * - `borrowedTrashKeepsAuthorization` : la poubelle de la ligne ne rend pas l'autorisation (Q7) ;
 * - `offlineBorrowedSwap` : l'échange hors ligne, autorisation puis ligne en un lot au retour du réseau (C31) ;
 * - `reprintForBorrow` : emprunt pour un deck dont les proxies sont d'une autre impression (C19) ;
 * - `cardSheetAndHome` : « Emprunter » et « Prêter » depuis la fiche d'une carte (D17), bouton de
 *   l'accueil dans ses deux états (D18) ;
 * - `sortAndJournal` : menu « Trier par », gardé dans l'adresse, du journal et de « Mes prêts » ;
 * - `offlineLoans` : prêt et emprunt pour un deck saisis hors ligne, rechargement, retour du réseau,
 *   rejeu sans refus, et un refus hors ligne qui ne met rien en file.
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

interface CardRef {
  id: number;
  latest_card_set_id: number;
  card_set_ids: number[];
}

interface LoanLineRead {
  card_id: number;
  language_code: string;
  card_set_id: number;
  quantity: number;
  inventory_id: number | null;
  deck_id: number | null;
  returned_quantity: number;
}

interface LoanRead {
  id: number;
  direction: "out" | "in";
  player_id: number;
  lent_on: string;
  lines: LoanLineRead[];
}

// --- Outils ------------------------------------------------------------------

const goHash = (page: Page, hash: string) =>
  page.evaluate((target) => {
    window.location.hash = target;
  }, hash);

const loansOf = (api: Api) => api.get<LoanRead[]>("/prets");
const unsortedOf = async (api: Api) =>
  (await api.get<InventoryRead[]>("/inventaires")).find((inventory) => inventory.kind === "unsorted") as InventoryRead;

async function putStock(api: Api, card: CardRef, language: string, quantity: number, inventoryId?: number, cardSetId?: number) {
  await api.post(
    "/stock",
    {
      card_id: card.id,
      language_code: language,
      card_set_id: cardSetId ?? card.latest_card_set_id,
      quantity_owned: quantity,
      ...(inventoryId === undefined ? {} : { inventory: { inventory_id: inventoryId } }),
    },
    201,
  );
}

async function newDeck(api: Api, name: string, card: CardRef, quantity: number, proxy: number, proxyAllowed = proxy > 0): Promise<number> {
  const deck = await api.post<{ id: number }>("/decks", { name, proxy_allowed: proxyAllowed }, 201);
  await api.post(
    `/decks/${deck.id}/cartes`,
    { card_id: card.id, language_code: "EN", card_set_id: card.latest_card_set_id, quantity, proxy_quantity: proxy },
    201,
  );
  return deck.id;
}

const printing = (card: CardRef) => ({ card_id: card.id, language_code: "EN", card_set_id: card.latest_card_set_id });

/** Catalogue téléchargé, file vide, page contrôlée par le service worker (rechargement hors ligne possible). */
async function openReady(nav: Lot14Nav, { page }: Fixtures, catalogSize = 10): Promise<void> {
  await nav.open(page);
  await expectCatalogDownloaded(page, catalogSize);
  await expectSynced(page);
  await waitForServiceWorkerControlAt(page, nav.desktop);
  await expectCatalogDownloaded(page, catalogSize);
  await expectSynced(page);
}

/** Ouvre « Mes prêts » par son adresse. */
async function openLoans(page: Page): Promise<void> {
  await goHash(page, "#/collection?rangement=prets");
  await expect(page.getByTestId("loans-view")).toBeVisible();
}

const loanForm = (page: Page): Locator => page.getByTestId("loan-form");
const loanRows = (page: Page): Locator => page.getByTestId("loan");

async function openNewLoan(page: Page, direction: "out" | "in"): Promise<Locator> {
  await page.getByTestId(`loan-new-${direction}`).click();
  const form = loanForm(page);
  await expect(form).toBeVisible();
  return form;
}

async function submitLoan(page: Page): Promise<void> {
  await page.getByTestId("loan-form-submit").click();
  await expect(loanForm(page)).toHaveCount(0);
}

const quantityField = (form: Locator, name: string) => form.getByRole("spinbutton", { name: new RegExp(`^Exemplaires : ${name}`) });

/** Rend des cartes depuis « Mes prêts » : le jour (facultatif) et le nombre d'exemplaires (toutes par défaut). */
async function returnFromLoans(page: Page, loan: Locator, options: { count?: number; day?: string; name?: string } = {}): Promise<void> {
  await loan.getByTestId("loan-return").click();
  const form = page.getByTestId("loan-return-form");
  await expect(form).toBeVisible();
  if (options.day) await form.getByTestId("loan-return-day").fill(options.day);
  if (options.count !== undefined) {
    await form.getByRole("spinbutton", { name: new RegExp(`^Rendus : ${options.name ?? "Awe"}`) }).fill(String(options.count));
  }
  await page.getByTestId("loan-return-submit").click();
  await expect(page.getByTestId("loan-return-sheet")).toHaveCount(0);
}

const cardRow = (page: Page, cardId: number) => page.locator(`[data-testid="deck-card"][data-card-id="${cardId}"]`);
const detailLine = (page: Page, cardId: number) => page.locator(`[data-testid="deck-card-line"][data-card-id="${cardId}"]`);

/** Une partie de tournoi : ouvre la saisie, choisit le tournoi et le deck, tente l'enregistrement. */
async function tryTournamentGame(page: Page, nav: Lot14Nav, tournament: string, deck: string): Promise<void> {
  await goToGamesAt(page, nav.desktop);
  await page.getByTestId(nav.desktop ? "games-new-desktop" : "game-add").click();
  await expect(page.getByTestId("game-form")).toBeVisible();
  await page.getByTestId("game-form-tournament").click();
  await page.getByTestId("game-tournament-picker-options").getByText(tournament).click();
  await chooseDeck(page, deck);
  await page.getByTestId("game-form-submit").click();
}

async function closeGameForm(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("game-form")).toHaveCount(0);
}

// --- 1. Prêt depuis un rangement, retours partiel puis complet, journal -------------

export async function lendFromInventory(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const awe = await cardInfo(api, CARDS.awe);
  const binder = await api.post<InventoryRead>("/inventaires", { name: "Échanges", kind: "binder", icon: "books", color: "green" }, 201);
  await putStock(api, awe, "EN", 3, binder.id);
  await api.post("/joueurs", { name: "Léa" }, 201);

  await openReady(nav, f);
  await openLoans(page);
  await expect(page.getByTestId("loans-empty")).toBeVisible();

  const form = await openNewLoan(page, "out");
  await form.getByTestId("loan-form-person-input").fill("Léa");
  await form.getByTestId("loan-form-source").selectOption({ label: "Échanges" });
  await form.getByTestId("loan-form-lendable-option").and(page.locator(`[data-card-id="${awe.id}"]`)).click();
  await expect(form.getByTestId("loan-form-line")).toHaveCount(1);
  await quantityField(form, "Awe").fill("2");
  await submitLoan(page);

  // Le prêt est dans « Mes prêts » tout de suite, avec ses deux nombres, puis au serveur.
  const loan = loanRows(page);
  await expect(loan).toHaveCount(1);
  await expect(loan.getByTestId("loan-title")).toHaveText("Prêté à Léa");
  await expect(loan.getByTestId("loan-line-remaining")).toHaveText("2 / 2");
  await expectSynced(page);
  const created = await loansOf(api);
  expect(created).toHaveLength(1);
  expect(created[0].lines).toEqual([expect.objectContaining({ card_id: awe.id, quantity: 2, inventory_id: binder.id, deck_id: null, returned_quantity: 0 })]);

  // Retour partiel : un exemplaire sur deux, le prêt reste.
  await returnFromLoans(page, loan, { count: 1 });
  await expect(loan).toHaveCount(1);
  await expect(loan.getByTestId("loan-line-remaining")).toHaveText("1 / 2");
  await expect(loan.getByTestId("loan-line-returns")).toContainText("1 exemplaire rendu");
  await expectSynced(page);
  expect((await loansOf(api))[0].lines[0].returned_quantity).toBe(1);

  // Retour du reste : le prêt clos quitte « Mes prêts » et entre au journal.
  await expect(page.getByTestId("loans-journal-open")).not.toContainText("(");
  await returnFromLoans(page, loan);
  await expect(page.getByTestId("loans-empty")).toBeVisible();
  await expect(loanRows(page)).toHaveCount(0);
  await expect(page.getByTestId("loans-journal-open")).toContainText("(1)");
  await expectSynced(page);
  expect((await loansOf(api))[0].lines[0].returned_quantity).toBe(2);

  await page.getByTestId("loans-journal-open").click();
  await expect(page.getByTestId("loans-journal")).toBeVisible();
  const row = page.getByTestId("journal-row");
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId("journal-qty")).toHaveText("× 2");
  await expect(row.getByTestId("journal-who")).toHaveText("Prêté à Léa");
  await expect(row.getByTestId("journal-card")).toContainText("Awe");
}

// --- 2. Prêt depuis un deck, ligne baissée sous ses prêtés (D14) --------------------

export async function lendFromDeck(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const awe = await cardInfo(api, CARDS.awe);
  const unsorted = await unsortedOf(api);
  await putStock(api, awe, "EN", 3, unsorted.id);
  const deckId = await newDeck(api, "Banu Princes", awe, 3, 0);
  await api.post("/joueurs", { name: "Léa" }, 201);

  await openReady(nav, f);
  await openLoans(page);
  const form = await openNewLoan(page, "out");
  await form.getByTestId("loan-form-person-input").fill("Léa");
  await form.getByTestId("loan-form-source").selectOption({ label: "Deck : Banu Princes" });
  await form.getByTestId("loan-form-lendable-option").and(page.locator(`[data-card-id="${awe.id}"]`)).click();
  await quantityField(form, "Awe").fill("2");
  await submitLoan(page);
  await expect(loanRows(page).getByTestId("loan-line")).toContainText("depuis Deck Banu Princes");
  await expectSynced(page);
  const [loan] = await loansOf(api);
  expect(loan.lines).toEqual([expect.objectContaining({ card_id: awe.id, quantity: 2, deck_id: deckId, inventory_id: null })]);

  // Le deck garde les trois exemplaires, deux portent l'icône « prêtée », et la mention le dit.
  await nav.openDeck(page, "Banu Princes");
  await expect(page.getByTestId("deck-lent-note")).toHaveText("avec au moins une carte prêtée");
  await expect(cardRow(page, awe.id)).toHaveAttribute("data-quantity", "3");
  await openDeckCardDetail(page, awe.id);
  await expect(detailLine(page, awe.id).getByTestId("deck-card-lent")).toHaveAttribute("data-count", "2");

  // D14 : la ligne baisse sous ses deux prêtés, les exemplaires qui en sortent restent prêtés, depuis « Non rangé ».
  const minus = page.getByRole("button", { name: /^Retirer un exemplaire de/ }).first();
  await minus.click();
  await expect(cardRow(page, awe.id)).toHaveAttribute("data-quantity", "2");
  await page.getByRole("button", { name: /^Retirer un exemplaire de/ }).first().click();
  await expect(cardRow(page, awe.id)).toHaveAttribute("data-quantity", "1");
  await expect(detailLine(page, awe.id).getByTestId("deck-card-lent")).toHaveAttribute("data-count", "1");
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  const after = (await loansOf(api))[0];
  expect(after.lines.reduce((total, line) => total + line.quantity, 0)).toBe(2);
  expect(after.lines).toHaveLength(2);
  expect(after.lines.find((line) => line.deck_id === deckId)).toMatchObject({ quantity: 1, inventory_id: null });
  expect(after.lines.find((line) => line.deck_id === null)).toMatchObject({ quantity: 1, inventory_id: unsorted.id });
}

// --- 3. D12 : une carte prêtée depuis le deck, partie de Grand Prix --------------------

export async function grandPrixLentDeck(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const awe = await cardInfo(api, CARDS.awe);
  const unsorted = await unsortedOf(api);
  await putStock(api, awe, "EN", 2, unsorted.id);
  const deckId = await newDeck(api, "Banu Princes", awe, 2, 0);
  const lea = await api.post<{ id: number }>("/joueurs", { name: "Léa" }, 201);
  await api.post(
    "/prets",
    { direction: "out", player: { player_id: lea.id }, lent_on: localDay(-5), lines: [{ ...printing(awe), quantity: 1, deck: { deck_id: deckId } }] },
    201,
  );
  await api.post(
    "/tournois",
    { name: "Grand Prix de Lyon", start_date: localDay(0), deck_policy: "mono", format: "constructed", event_tier: "grand_prix", round_count: 3 },
    201,
  );

  await openReady(nav, f);
  await tryTournamentGame(page, nav, "Grand Prix de Lyon", "Banu Princes");
  await expect(page.getByTestId("game-form-error")).toContainText("a 1 carte prêtée pendant le tournoi");
  await expectSynced(page); // rien n'est parti : le refus est local, avant la file
  expect(await readOutbox(page)).toEqual([]);
  await closeGameForm(page);

  // Le retour, daté avant le tournoi : la carte n'est plus prêtée pendant ses jours.
  await openLoans(page);
  await returnFromLoans(page, loanRows(page).first(), { day: localDay(-1) });
  await expect(page.getByTestId("loans-empty")).toBeVisible();
  await expectSynced(page);

  await tryTournamentGame(page, nav, "Grand Prix de Lyon", "Banu Princes");
  await expect(page.getByTestId("game-form")).toHaveCount(0);
  await expect(page.getByTestId("game-item")).toHaveCount(1);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  expect(await api.get<unknown[]>("/parties")).toHaveLength(1);
}

// --- 4. D20 et D22 : un deck qui joue des proxies en Grand Prix ---------------------------

async function borrowFromDeckLine(page: Page, cardId: number, person: string, quantity?: number): Promise<void> {
  const toggle = page.getByTestId("deck-card-proxies-toggle");
  await expect(async () => {
    await openDeckCardDetail(page, cardId);
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await expect(page.getByTestId("deck-card-borrow")).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  await page.getByTestId("deck-card-borrow-new").first().click();
  const form = loanForm(page);
  await expect(form).toBeVisible();
  await form.getByTestId("loan-form-person-input").fill(person);
  if (quantity !== undefined) await form.getByRole("spinbutton", { name: /^Exemplaires : / }).fill(String(quantity));
  await submitLoan(page);
}

export async function grandPrixProxyDeck(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const awe = await cardInfo(api, CARDS.awe);
  await newDeck(api, "Gangrel Proxies", awe, 2, 2);
  await api.post("/joueurs", { name: "Marc" }, 201);
  const tournament = (name: string, extra: object) =>
    api.post("/tournois", { name, deck_policy: "mono", format: "constructed", event_tier: "grand_prix", round_count: 3, ...extra }, 201);
  await tournament("Grand Prix passé", { start_date: localDay(-3), end_date: localDay(-2) });
  await tournament("Grand Prix du jour", { start_date: localDay(0) });

  await openReady(nav, f);

  // D22 : un tournoi terminé n'est pas contrôlé, le deck à proxies y passe.
  await tryTournamentGame(page, nav, "Grand Prix passé", "Gangrel Proxies");
  await expect(page.getByTestId("game-form")).toHaveCount(0);
  await expect(page.getByTestId("game-item")).toHaveCount(1);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");

  // D20 : le tournoi du jour refuse le même deck, deux proxies à l'appui.
  await tryTournamentGame(page, nav, "Grand Prix du jour", "Gangrel Proxies");
  await expect(page.getByTestId("game-form-error")).toContainText("joue 2 cartes proxy pendant le tournoi");
  await expect(page.getByTestId("game-form-error")).toContainText("VEKN 4.5");
  await closeGameForm(page);
  expect(await readOutbox(page)).toEqual([]);

  // Deux cartes empruntées tiennent la place des proxies : le deck est accepté.
  await nav.openDeck(page, "Gangrel Proxies");
  await borrowFromDeckLine(page, awe.id, "Marc", 2);
  await expect(detailLine(page, awe.id).getByTestId("deck-card-borrowed")).toHaveAttribute("data-count", "2");
  await expectSynced(page);
  await tryTournamentGame(page, nav, "Grand Prix du jour", "Gangrel Proxies");
  await expect(page.getByTestId("game-form")).toHaveCount(0);
  await expect(page.getByTestId("game-item")).toHaveCount(2);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  expect(await api.get<unknown[]>("/parties")).toHaveLength(2);
}

// --- 5. D21 : un emprunt rend le deck « Complet », « Rendre » depuis la ligne du deck ---------

const statusOf = async (api: Api, id: number) => (await api.get<DeckRead>(`/decks/${id}`)).status;

export async function borrowedCompletesDeck(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const byVekn = await vdbCatalog(api);
  // Un deck de taille réelle, légal, dont une seule carte joue un proxy : « En préparation ».
  let proxied: number | null = null;
  const deckId = await newFullDeck(api, byVekn, "Deck presque complet", {
    proxyOf: (vekn) => {
      proxied ??= vekn;
      return vekn === proxied ? 1 : 0;
    },
  });
  const card = byVekn(proxied as unknown as number);
  expect(await statusOf(api, deckId)).toBe("draft");
  expect((await api.get<DeckRead>(`/decks/${deckId}`)).proxy_allowed).toBe(true);
  const lineOf = async () => (await api.get<DeckRead>(`/decks/${deckId}`)).cards.find((line) => line.card_id === card.id);
  const before = await lineOf();

  await openReady(nav, f, 75);
  await nav.openDeck(page, "Deck presque complet");
  await expect(page.getByTestId("deck-status")).toHaveAttribute("data-status", "draft");
  await borrowFromDeckLine(page, card.id, "Marc");
  await expect(detailLine(page, card.id).getByTestId("deck-card-borrowed")).toHaveAttribute("data-count", "1");
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");

  // Le serveur : la carte empruntée compte comme réelle, le deck est « Complet », l'autorisation de proxy est retirée.
  expect(await lineOf()).toMatchObject({ quantity: before?.quantity, proxy_quantity: 0 });
  expect(await statusOf(api, deckId)).toBe("active");
  expect((await api.get<DeckRead>(`/decks/${deckId}`)).proxy_allowed).toBe(false);
  await page.reload();
  await expectSynced(page);
  await nav.openDeck(page, "Deck presque complet");
  await expect(page.getByTestId("deck-status")).toHaveAttribute("data-status", "active");
  await expect(page.getByTestId("deck-proxy-allowed")).toHaveCount(0);

  // « Rendre » depuis la ligne : le proxy revient, le deck repasse « En préparation », l'autorisation lui est rendue.
  await openDeckCardDetail(page, card.id);
  await detailLine(page, card.id).getByTestId("deck-card-return-toggle").click();
  await expect(page.getByTestId("deck-card-return-hint")).toHaveText("Le deck retrouve 1 proxy à la place de cette carte.");
  await expect(page.getByTestId("deck-card-return-loan-name")).toContainText("Emprunté à Marc");
  await page.getByTestId("deck-card-return-confirm").click();
  await expect(page.getByTestId("deck-card-return")).toHaveCount(0);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  expect(await lineOf()).toMatchObject({ quantity: before?.quantity, proxy_quantity: 1 });
  expect(await statusOf(api, deckId)).toBe("draft");
  expect((await api.get<DeckRead>(`/decks/${deckId}`)).proxy_allowed).toBe(true);
  await page.reload();
  await expectSynced(page);
  await nav.openDeck(page, "Deck presque complet");
  await expect(page.getByTestId("deck-status")).toHaveAttribute("data-status", "draft");
  await expect(page.getByTestId("deck-card-borrowed")).toHaveCount(0);
  await openLoans(page);
  await expect(page.getByTestId("loans-empty")).toBeVisible();
  expect((await loansOf(api))[0].lines[0].returned_quantity).toBe(1);
}

// --- 6. Un emprunt sans deck (D7, D13), mis dans un deck, « le deck retrouve N proxies » ------

export async function borrowedServesDeck(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const aura = await cardInfo(api, CARDS.aura);
  const deckId = await newDeck(api, "Gangrel Proxies", aura, 2, 2);

  await openReady(nav, f);
  await openLoans(page);
  const form = await openNewLoan(page, "in");
  await form.getByTestId("loan-form-person-input").fill("Marc");
  await expect(form.getByTestId("loan-form-person-new")).toBeVisible(); // la personne sera ajoutée au carnet
  await form.getByLabel("Rechercher une carte").fill("aura");
  await form.getByTestId("card-picker-option").filter({ hasText: CARDS.aura }).first().click();
  await chooseLanguage(form, "EN");
  await form.getByRole("spinbutton", { name: "Exemplaires empruntés" }).fill("2");
  await form.getByTestId("loan-form-borrow-add").click();
  await expect(form.getByTestId("loan-form-line")).toHaveCount(1);
  await expect(form.getByTestId("loan-form-line-deck")).toHaveValue(""); // « Aucun deck »
  await submitLoan(page);

  const loan = loanRows(page);
  await expect(loan.getByTestId("loan-title")).toHaveText("Emprunté à Marc");
  await expect(loan.getByTestId("loan-line-remaining")).toHaveText("2 / 2");
  await expectSynced(page);
  const [created] = await loansOf(api);
  expect(created.direction).toBe("in");
  expect(created.lines).toEqual([expect.objectContaining({ card_id: aura.id, quantity: 2, deck_id: null, inventory_id: null })]);
  expect((await api.get<Array<{ name: string }>>("/joueurs")).map((player) => player.name)).toContain("Marc");

  // D7, D13 : la carte empruntée est dans « Mes prêts », mais on ne peut pas la prêter plus loin.
  const lend = await openNewLoan(page, "out");
  await expect(lend.getByTestId("loan-form-lendable-empty")).toBeVisible();
  await expect(lend.getByTestId("loan-form-lendable-option")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(loanForm(page)).toHaveCount(0);

  // Dans le deck, aucun libre : la carte empruntée est proposée (D24), par « Prendre dans la collection » comme ici, et il en entre une partie.
  await nav.openDeck(page, "Gangrel Proxies");
  const toggle = page.getByTestId("deck-card-proxies-toggle");
  await expect(async () => {
    await openDeckCardDetail(page, aura.id);
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await expect(page.getByTestId("deck-card-borrow-existing")).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  await expect(page.getByTestId("deck-card-take-hint")).toContainText("2 cartes empruntées sans deck");
  await page.getByTestId("deck-card-borrow-put").click();
  await expect(detailLine(page, aura.id).getByTestId("deck-card-borrowed")).toHaveAttribute("data-count", "1");
  await expectSynced(page);
  const split = (await loansOf(api))[0];
  expect(split.lines.map((line) => [line.quantity, line.deck_id]).sort()).toEqual([[1, deckId], [1, null]].sort());
  expect((await api.get<DeckRead>(`/decks/${deckId}`)).cards[0]).toMatchObject({ quantity: 2, proxy_quantity: 1 });

  // « Mes prêts » dit le deck servi ; supprimer l'emprunt, puis le rendre, remet le proxy.
  await openLoans(page);
  await expect(loan.getByTestId("loan-line")).toHaveCount(2);
  await expect(loan.getByTestId("loan-line-deck")).toHaveText(/pour le deck « Gangrel Proxies »/);
  await loan.getByTestId("loan-delete").click();
  await expect(page.getByTestId("loan-delete-confirmation")).toContainText("Le deck « Gangrel Proxies » retrouve 1 proxy.");
  await page.getByTestId("loan-delete-keep").click();
  await expect(page.getByTestId("loan-delete-confirmation")).toHaveCount(0);

  await loan.getByTestId("loan-return").click();
  await expect(page.getByTestId("loan-return-refill")).toContainText("Le deck « Gangrel Proxies » retrouve 1 proxy.");
  await page.getByTestId("loan-return-submit").click();
  await expect(page.getByTestId("loan-return-sheet")).toHaveCount(0);
  await expect(page.getByTestId("loans-empty")).toBeVisible();
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  expect((await api.get<DeckRead>(`/decks/${deckId}`)).cards[0]).toMatchObject({ quantity: 2, proxy_quantity: 2 });
  await nav.openDeck(page, "Gangrel Proxies");
  await expect(page.getByTestId("deck-card-borrowed")).toHaveCount(0);
}

// --- 7. C23 : une ligne de deck baissée, puis retirée, sous ses empruntés --------------------

export async function borrowedLeavesDeck(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const awe = await cardInfo(api, CARDS.awe);
  const deckId = await newDeck(api, "Banu Princes", awe, 2, 2);
  const marc = await api.post<{ id: number }>("/joueurs", { name: "Marc" }, 201);
  await api.post(
    "/prets",
    { direction: "in", player: { player_id: marc.id }, lent_on: localDay(-1), lines: [{ ...printing(awe), quantity: 2, deck: { deck_id: deckId } }] },
    201,
  );

  await openReady(nav, f);
  await nav.openDeck(page, "Banu Princes");
  await openDeckCardDetail(page, awe.id);
  await expect(detailLine(page, awe.id).getByTestId("deck-card-borrowed")).toHaveAttribute("data-count", "2");
  await expect(page.getByTestId("deck-card-borrowed-hint")).toBeVisible();

  // D23 : le « − » d'une ligne toute empruntée (2, 0) échange une carte contre un proxy, (2, 1), l'avis le dit sur la ligne.
  await page.getByRole("button", { name: /^Remplacer par un proxy un exemplaire emprunté de/ }).click();
  await expect(cardRow(page, awe.id)).toHaveAttribute("data-quantity", "2");
  await expect(detailLine(page, awe.id)).toHaveAttribute("data-proxy-quantity", "1");
  await expect(page.getByTestId("deck-card-borrowed-leaving")).toContainText("1 carte empruntée quitte le deck, remplacée par un proxy");
  await expect(page.getByTestId("deck-card-borrowed-leaving")).not.toContainText("autorise de nouveau");
  await expect(page.getByTestId("deck-removed-borrowed-notice")).toHaveCount(0);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  const swapped = await api.get<DeckRead>(`/decks/${deckId}`);
  expect(swapped.cards).toEqual([expect.objectContaining({ quantity: 2, proxy_quantity: 1 })]);
  expect(swapped.proxy_allowed).toBe(true);
  const [swappedLoan] = await loansOf(api);
  expect(swappedLoan.lines.reduce((total, line) => total + line.quantity - line.returned_quantity, 0)).toBe(2);
  expect(swappedLoan.lines.filter((line) => line.deck_id === null).reduce((total, line) => total + line.quantity, 0)).toBe(1);
  expect(swappedLoan.lines.filter((line) => line.deck_id === deckId).reduce((total, line) => total + line.quantity, 0)).toBe(1);

  // La poubelle retire toute la ligne d'un coup : la ligne disparaît, l'avis passe en tête de la composition (C23).
  await cardRow(page, awe.id).getByTestId("deck-card-line-remove").click();
  await expect(cardRow(page, awe.id)).toHaveCount(0);
  const notice = page.getByTestId("deck-removed-borrowed-notice");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("quitte");
  await expect(notice).toContainText("Mes prêts");
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  await page.getByTestId("deck-removed-borrowed-close").click();
  await expect(notice).toHaveCount(0);

  // Le serveur : le deck n'a plus la carte, l'emprunt court toujours et ne sert plus aucun deck.
  expect((await api.get<DeckRead>(`/decks/${deckId}`)).cards).toEqual([]);
  const [loan] = await loansOf(api);
  expect(loan.lines.reduce((total, line) => total + line.quantity - line.returned_quantity, 0)).toBe(2);
  expect(loan.lines.every((line) => line.deck_id === null)).toBe(true);
  await openLoans(page);
  await expect(loanRows(page)).toHaveCount(1);
  await expect(loanRows(page).getByTestId("loan-line-deck")).toHaveCount(0);
  await expect(loanRows(page).getByTestId("loan-line-remaining").first()).toContainText("/");
}

const remainingOf = (loan: LoanRead, deckId?: number | null) =>
  loan.lines
    .filter((line) => deckId === undefined || line.deck_id === deckId)
    .reduce((total, line) => total + line.quantity - line.returned_quantity, 0);

const swapButton = (page: Page) => page.getByRole("button", { name: /^Remplacer par un proxy un exemplaire emprunté de/ });

// --- 7b. Q6 : le « − » à 1 sur une ligne empruntée échange d'abord, puis retire la ligne ----------

export async function borrowedLastOneSwaps(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const awe = await cardInfo(api, CARDS.awe);
  const deckId = await newDeck(api, "Banu Princes", awe, 1, 1);
  const marc = await api.post<{ id: number }>("/joueurs", { name: "Marc" }, 201);
  await api.post(
    "/prets",
    { direction: "in", player: { player_id: marc.id }, lent_on: localDay(-1), lines: [{ ...printing(awe), quantity: 1, deck: { deck_id: deckId } }] },
    201,
  );

  await openReady(nav, f);
  await nav.openDeck(page, "Banu Princes");
  await openDeckCardDetail(page, awe.id);
  await expect(detailLine(page, awe.id).getByTestId("deck-card-borrowed")).toHaveAttribute("data-count", "1");
  await expect(detailLine(page, awe.id)).toHaveAttribute("data-proxy-quantity", "0");

  // Premier « − » : la carte empruntée sort, un proxy prend sa place, (1, 0) devient (1, 1), sans avis de tête.
  await swapButton(page).click();
  await expect(cardRow(page, awe.id)).toHaveAttribute("data-quantity", "1");
  await expect(detailLine(page, awe.id)).toHaveAttribute("data-proxy-quantity", "1");
  await expect(page.getByTestId("deck-card-borrowed-leaving")).toContainText("1 carte empruntée quitte le deck, remplacée par un proxy");
  await expect(page.getByTestId("deck-removed-borrowed-notice")).toHaveCount(0);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  expect((await api.get<DeckRead>(`/decks/${deckId}`)).cards).toEqual([expect.objectContaining({ quantity: 1, proxy_quantity: 1 })]);

  // Second « − » : la ligne ne tient plus de carte empruntée, elle est retirée, sans avis.
  await page.getByRole("button", { name: /^Retirer Awe \(EN\) du deck$/ }).click();
  await expect(cardRow(page, awe.id)).toHaveCount(0);
  await expect(page.getByTestId("deck-removed-borrowed-notice")).toHaveCount(0);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");

  // Le serveur : le deck n'a plus la carte, l'emprunt court toujours sans deck.
  expect((await api.get<DeckRead>(`/decks/${deckId}`)).cards).toEqual([]);
  const [loan] = await loansOf(api);
  expect(remainingOf(loan)).toBe(1);
  expect(remainingOf(loan, null)).toBe(1);
}

// --- 7c. D21 et D23 : un deck « Complet » par un emprunt, l'échange rend l'autorisation -----------

/** Un deck légal de taille réelle, « Complet » par une carte empruntée d'un seul exemplaire (autorisation retirée). */
async function completeByBorrowing(f: Fixtures, nav: Lot14Nav) {
  const { page, api } = f;
  const byVekn = await vdbCatalog(api);
  let single: number | null = null;
  const deckId = await newFullDeck(api, byVekn, "Deck presque complet", {
    proxyOf: (vekn, quantity) => {
      if (single === null && quantity === 1) single = vekn;
      return vekn === single ? 1 : 0;
    },
  });
  const card = byVekn(single as unknown as number);
  expect(await statusOf(api, deckId)).toBe("draft");

  await openReady(nav, f, 75);
  await nav.openDeck(page, "Deck presque complet");
  await borrowFromDeckLine(page, card.id, "Marc");
  await expect(detailLine(page, card.id).getByTestId("deck-card-borrowed")).toHaveAttribute("data-count", "1");
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  const deck = await api.get<DeckRead>(`/decks/${deckId}`);
  expect(deck.status).toBe("active");
  expect(deck.proxy_allowed).toBe(false);
  expect(deck.cards.find((line) => line.card_id === card.id)).toMatchObject({ quantity: 1, proxy_quantity: 0 });
  // L'appareil relit le deck : il sait l'autorisation retirée avant le geste.
  await page.reload();
  await expectSynced(page);
  await nav.openDeck(page, "Deck presque complet");
  await expect(page.getByTestId("deck-status")).toHaveAttribute("data-status", "active");
  return { deckId, card };
}

export async function borrowedSwapRestoresAuthorization(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const { deckId, card } = await completeByBorrowing(f, nav);

  await openDeckCardDetail(page, card.id);
  await swapButton(page).click();
  await expect(cardRow(page, card.id)).toHaveAttribute("data-quantity", "1");
  await expect(detailLine(page, card.id)).toHaveAttribute("data-proxy-quantity", "1");
  await expect(page.getByTestId("deck-card-borrowed-leaving")).toContainText("Le deck autorise de nouveau les proxies.");
  await expect(page.getByTestId("deck-removed-borrowed-notice")).toHaveCount(0);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");

  // Le serveur : « En préparation », autorisation rendue, la ligne joue un proxy, l'emprunt court sans deck.
  const deck = await api.get<DeckRead>(`/decks/${deckId}`);
  expect(deck.status).toBe("draft");
  expect(deck.proxy_allowed).toBe(true);
  expect(deck.cards.find((line) => line.card_id === card.id)).toMatchObject({ quantity: 1, proxy_quantity: 1 });
  const [loan] = await loansOf(api);
  expect(remainingOf(loan)).toBe(1);
  expect(remainingOf(loan, null)).toBe(1);
  await page.reload();
  await expectSynced(page);
  await nav.openDeck(page, "Deck presque complet");
  await expect(page.getByTestId("deck-status")).toHaveAttribute("data-status", "draft");
  await expect(page.getByTestId("deck-proxy-allowed")).toBeVisible();
}

// --- 7d. Q7 : la poubelle d'une ligne empruntée ne rend pas l'autorisation -------------------------

export async function borrowedTrashKeepsAuthorization(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const { deckId, card } = await completeByBorrowing(f, nav);

  await cardRow(page, card.id).getByTestId("deck-card-line-remove").click();
  await expect(cardRow(page, card.id)).toHaveCount(0);
  const notice = page.getByTestId("deck-removed-borrowed-notice");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("quitte");
  await expect(notice).not.toContainText("autorise de nouveau");
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");

  const deck = await api.get<DeckRead>(`/decks/${deckId}`);
  expect(deck.proxy_allowed).toBe(false);
  expect(deck.cards.find((line) => line.card_id === card.id)).toBeUndefined();
  const [loan] = await loansOf(api);
  expect(remainingOf(loan)).toBe(1);
  expect(remainingOf(loan, null)).toBe(1);
  await expect(page.getByTestId("deck-proxy-allowed")).toHaveCount(0);
}

// --- 7e. D23 hors ligne : « − » sur une ligne empruntée, rechargement, rejeu en un lot ---------------

export async function offlineBorrowedSwap(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, context, api } = f;
  const syncCalls = recordSyncRequests(page);
  const { deckId, card } = await completeByBorrowing(f, nav);
  const calls = syncCalls.length;

  await context.setOffline(true);
  await openDeckCardDetail(page, card.id);
  await swapButton(page).click();
  await expect(cardRow(page, card.id)).toHaveAttribute("data-quantity", "1");
  await expect(detailLine(page, card.id)).toHaveAttribute("data-proxy-quantity", "1");
  await expect(page.getByTestId("deck-card-borrowed-leaving")).toContainText("Le deck autorise de nouveau les proxies.");
  await expectPending(page, 2);
  // L'autorisation passe devant la ligne, dans la même transaction de la file.
  const queued = (await readOutbox(page)).map((row) => row.type);
  expect(queued).toEqual(["deck.update", "deck_card.upsert"]);
  expect(syncCalls).toHaveLength(calls);
  expect((await api.get<DeckRead>(`/decks/${deckId}`)).proxy_allowed).toBe(false);

  // Le rechargement hors ligne garde la file et la ligne échangée.
  await page.reload();
  await expect(syncStatus(page)).toHaveAttribute("data-state", "offline");
  await expectPending(page, 2);
  await nav.openDeck(page, "Deck presque complet");
  await expect(cardRow(page, card.id)).toHaveAttribute("data-quantity", "1");
  await expect(cardRow(page, card.id)).toHaveCount(1);
  expect(syncCalls).toHaveLength(calls);

  // Le retour du réseau : un seul lot, aucun refus, l'état du serveur est juste.
  await context.setOffline(false);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  expect(syncCalls).toHaveLength(calls + 1);
  expect(syncCalls[calls].operations.map((entry) => entry.type)).toEqual(queued);
  const deck = await api.get<DeckRead>(`/decks/${deckId}`);
  expect(deck.proxy_allowed).toBe(true);
  expect(deck.status).toBe("draft");
  expect(deck.cards.find((line) => line.card_id === card.id)).toMatchObject({ quantity: 1, proxy_quantity: 1 });
  const [loan] = await loansOf(api);
  expect(remainingOf(loan)).toBe(1);
  expect(remainingOf(loan, null)).toBe(1);
}

// --- 8. C19 : un emprunt pour un deck dont les proxies sont d'une autre impression -----------

export async function reprintForBorrow(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, context, api } = f;
  const syncCalls = recordSyncRequests(page);
  const awe = await cardInfo(api, CARDS.awe);
  const older = awe.card_set_ids.find((id) => id !== awe.latest_card_set_id);
  expect(older, "Awe doit avoir au moins deux impressions dans l'échantillon").toBeDefined();
  const deckId = await newDeck(api, "Banu Princes", awe, 2, 2);
  await api.post("/joueurs", { name: "Marc" }, 201);

  await openReady(nav, f);
  await context.setOffline(true);
  await openLoans(page);
  const form = await openNewLoan(page, "in");
  await form.getByTestId("loan-form-person-input").fill("Marc");
  await form.getByLabel("Rechercher une carte").fill("awe");
  await form.getByTestId("card-picker-option").filter({ hasText: CARDS.awe }).first().click();
  await chooseLanguage(form, "EN");
  await form.getByTestId("loan-form-borrow-set").selectOption(String(older));
  await form.getByTestId("loan-form-borrow-add").click();

  // Les proxies du deck sont de l'impression récente : le choix du deck propose de les changer d'impression.
  const offer = form.locator('[data-testid="loan-form-line-deck"] option[data-plan="reprint"]');
  await expect(offer).toHaveCount(1);
  await expect(offer).toContainText("Banu Princes");
  await expect(offer).toContainText("changé d'impression");
  await form.getByTestId("loan-form-line-deck").selectOption((await offer.getAttribute("value")) as string);
  await expect(form.getByTestId("loan-form-line-deck-hint")).toBeVisible();
  await submitLoan(page);

  // Hors ligne, dans cet ordre : le changement d'impression, puis l'emprunt.
  await expectPending(page, 2);
  expect((await readOutbox(page)).map((row) => row.type)).toEqual(["deck_card.reprint", "loan.create"]);
  expect(syncCalls).toHaveLength(0);
  await context.setOffline(false);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  expect(syncCalls).toHaveLength(1);
  expect(syncCalls[0].operations.map((entry) => entry.type)).toEqual(["deck_card.reprint", "loan.create"]);

  const deck = await api.get<DeckRead>(`/decks/${deckId}`);
  expect(deck.cards).toHaveLength(2);
  expect(deck.cards.find((line) => line.card_set_id === awe.latest_card_set_id)).toMatchObject({ quantity: 1, proxy_quantity: 1 });
  expect(deck.cards.find((line) => line.card_set_id === older)).toMatchObject({ quantity: 1, proxy_quantity: 0 });
  const [loan] = await loansOf(api);
  expect(loan.lines).toEqual([expect.objectContaining({ card_set_id: older, quantity: 1, deck_id: deckId })]);

  await nav.openDeck(page, "Banu Princes");
  await openDeckCardDetail(page, awe.id);
  await expect(detailLine(page, awe.id).getByTestId("deck-card-borrowed")).toHaveCount(1); // la ligne de l'impression ancienne, une seule
  await expect(page.getByTestId("deck-card-line")).toHaveCount(2);
}

// --- 9. D17 et D18 : la fiche d'une carte et le bouton de l'accueil --------------------------

export async function cardSheetAndHome(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const awe = await cardInfo(api, CARDS.awe);
  const unsorted = await unsortedOf(api);
  await putStock(api, awe, "EN", 2, unsorted.id);
  await api.post("/joueurs", { name: "Léa" }, 201);

  await openReady(nav, f);
  // D18 : aucun prêt en cours, « Prêter une carte » ouvre la saisie d'un prêt.
  await goHash(page, "#/");
  const button = page.getByTestId("home-loans-follow");
  await expect(button).toHaveAttribute("data-mode", "lend");
  await expect(button).toHaveText(/^Prêter( une carte)?$/);
  await button.click();
  await expect(loanForm(page)).toHaveAttribute("data-direction", "out");
  await page.keyboard.press("Escape");
  await expect(loanForm(page)).toHaveCount(0);

  // D17 : « Emprunter » et « Prêter » depuis la fiche, la saisie arrive remplie.
  await nav.goToStock(page);
  const entry = page.getByTestId("stock-entry").and(page.locator(`[data-card-id="${awe.id}"][data-language="EN"]`));
  await entry.getByRole("button", { name: /^Modifier / }).click();
  await expect(page.getByTestId("stock-form-sheet")).toBeVisible();
  await expect(page.getByTestId("stock-line-borrow")).toBeVisible();
  await page.getByTestId("stock-line-borrow").click();
  await expect(loanForm(page)).toHaveAttribute("data-direction", "in");
  const borrowLine = loanForm(page).getByTestId("loan-form-line");
  await expect(borrowLine).toHaveAttribute("data-card-id", String(awe.id));
  await expect(borrowLine).toHaveAttribute("data-language", "EN");
  await page.keyboard.press("Escape"); // retour à la fiche
  await expect(loanForm(page)).toHaveCount(0);
  await expect(page.getByTestId("stock-form-sheet")).toBeVisible();

  await page.getByTestId("stock-line-lend").click();
  const form = loanForm(page);
  await expect(form).toHaveAttribute("data-direction", "out");
  await expect(form.getByTestId("loan-form-line")).toHaveAttribute("data-card-id", String(awe.id));
  await form.getByTestId("loan-form-person-input").fill("Léa");
  await submitLoan(page);
  await expectSynced(page);
  const [loan] = await loansOf(api);
  expect(loan).toMatchObject({ direction: "out" });
  expect(loan.lines).toEqual([expect.objectContaining({ card_id: awe.id, quantity: 1, inventory_id: unsorted.id })]);

  // D18 : un prêt en cours, le bouton devient « Suivre mes prêts » et mène à « Mes prêts ».
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("stock-form-sheet")).toHaveCount(0);
  await goHash(page, "#/");
  await expect(button).toHaveAttribute("data-mode", "follow");
  await expect(button).toHaveText(/^(Suivre mes prêts|Prêts)$/);
  await button.click();
  await expect(page.getByTestId("loans-view")).toBeVisible();
  expect(page.url()).toContain("rangement=prets");
  await expect(loanRows(page)).toHaveCount(1);
}

// --- 10. Menu « Trier par » de « Mes prêts » et du journal, gardé dans l'adresse ---------------

const titles = (page: Page) => page.getByTestId("loan-title").allTextContents();
const journalWho = (page: Page) => page.getByTestId("journal-who").allTextContents();

export async function sortAndJournal(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const awe = await cardInfo(api, CARDS.awe);
  const aura = await cardInfo(api, CARDS.aura);
  const unsorted = await unsortedOf(api);
  await putStock(api, awe, "EN", 3, unsorted.id);
  await putStock(api, aura, "EN", 3, unsorted.id);
  const person = async (name: string) => (await api.post<{ id: number }>("/joueurs", { name }, 201)).id;
  const [anne, marc, zoe] = [await person("Anne"), await person("Marc"), await person("Zoé")];
  const create = (direction: "out" | "in", who: number, card: CardRef, lentOn: number, dueOn: number | null) =>
    api.post<{ id: number }>(
      "/prets",
      {
        direction,
        player: { player_id: who },
        lent_on: localDay(lentOn),
        ...(dueOn === null ? {} : { due_on: localDay(dueOn) }),
        lines: [{ ...printing(card), quantity: 1 }],
      },
      201,
    );
  const close = (id: number, card: CardRef, day: number) =>
    api.post(`/prets/${id}/retours`, { returned_on: localDay(day), lines: [{ ...printing(card), quantity: 1 }] }, 200);
  await create("out", zoe, awe, -30, -8); // en retard
  await create("out", anne, aura, -5, 10);
  await create("in", marc, awe, -2, null);
  await close((await create("out", marc, aura, -40, null)).id, aura, -35);
  await close((await create("out", anne, awe, -20, null)).id, awe, -12);

  await openReady(nav, f);
  await openLoans(page);
  const sort = page.getByTestId("loans-sort");

  // Par défaut : l'échéance, le retard d'abord, les prêtés avant les empruntés.
  await expect(sort).toHaveValue("due");
  await expect.poll(() => titles(page)).toEqual(["Prêté à Zoé", "Prêté à Anne", "Emprunté à Marc"]);
  await expect(loanRows(page).first().getByTestId("loan-overdue")).toBeVisible();
  expect(page.url()).not.toContain("tri=");

  // Par personne : l'adresse le garde, le rechargement aussi.
  await sort.selectOption("person");
  await expect.poll(() => titles(page)).toEqual(["Prêté à Anne", "Prêté à Zoé", "Emprunté à Marc"]);
  expect(page.url()).toContain("tri=person");
  await page.reload();
  await expectSynced(page);
  await expect(page.getByTestId("loans-sort")).toHaveValue("person");
  await expect.poll(() => titles(page)).toEqual(["Prêté à Anne", "Prêté à Zoé", "Emprunté à Marc"]);
  await page.getByTestId("loans-sort").selectOption("due");
  expect(page.url()).not.toContain("tri=");

  // Le journal : le plus récemment clos d'abord, puis les autres colonnes ; passer d'une vue à l'autre abandonne le tri.
  await expect(page.getByTestId("loans-journal-open")).toContainText("(2)");
  await page.getByTestId("loans-journal-open").click();
  await expect(page.getByTestId("loans-journal")).toBeVisible();
  expect(page.url()).toContain("vue=journal");
  await expect(page.getByTestId("loans-sort")).toHaveValue("closed");
  await expect.poll(() => journalWho(page)).toEqual(["Prêté à Anne", "Prêté à Marc"]);
  await page.getByTestId("loans-sort").selectOption("card");
  await expect.poll(() => journalWho(page)).toEqual(["Prêté à Marc", "Prêté à Anne"]); // Aura Absorption avant Awe
  expect(page.url()).toContain("tri=card");
  await page.getByTestId("loans-sort").selectOption("person");
  await expect.poll(() => journalWho(page)).toEqual(["Prêté à Anne", "Prêté à Marc"]);
  await page.reload();
  await expectSynced(page);
  await expect(page.getByTestId("loans-sort")).toHaveValue("person");
  await expect(page.getByTestId("journal-row")).toHaveCount(2);

  // Supprimer un prêt du journal : confirmation, puis le serveur ne l'a plus.
  await page.getByTestId("journal-delete").first().click();
  await expect(page.getByTestId("loan-delete-confirmation")).toContainText("Son historique disparaît");
  await page.getByTestId("loan-delete-confirm").click();
  await expect(page.getByTestId("journal-row")).toHaveCount(1);
  await expectSynced(page);
  expect(await loansOf(api)).toHaveLength(4);

  await page.getByTestId("loans-journal-back").click();
  await expect(page.getByTestId("loans-journal")).toHaveCount(0);
  expect(page.url()).not.toContain("tri=");
  expect(page.url()).not.toContain("vue=");
  await expect(page.getByTestId("loans-sort")).toHaveValue("due");
}

// --- 11. Hors ligne : prêt et emprunt pour un deck, rechargement, rejeu ------------------------
export async function offlineLoans(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, context, api } = f;
  const syncCalls = recordSyncRequests(page);
  const awe = await cardInfo(api, CARDS.awe);
  const aura = await cardInfo(api, CARDS.aura);
  const unsorted = await unsortedOf(api);
  await putStock(api, aura, "EN", 2, unsorted.id);
  const deckId = await newDeck(api, "Hors ligne", awe, 2, 2);
  const archivedId = await newDeck(api, "À archiver", awe, 2, 2);
  await api.post("/joueurs", { name: "Léa" }, 201);
  await api.post("/joueurs", { name: "Marc" }, 201);
  const zoe = await api.post<{ id: number }>("/joueurs", { name: "Zoé" }, 201);
  // Un emprunt déjà au serveur, qui sert « À archiver » : la file n'en contient pas la création.
  await api.post(
    "/prets",
    { direction: "in", player: { player_id: zoe.id }, lent_on: localDay(-1), lines: [{ ...printing(awe), quantity: 1, deck: { deck_id: archivedId } }] },
    201,
  );

  await openReady(nav, f);
  await context.setOffline(true);

  // 1. Un prêt sortant, depuis « Non rangé ».
  await openLoans(page);
  const lend = await openNewLoan(page, "out");
  await lend.getByTestId("loan-form-person-input").fill("Léa");
  await lend.getByTestId("loan-form-lendable-option").and(page.locator(`[data-card-id="${aura.id}"]`)).click();
  await submitLoan(page);
  await expectPending(page, 1);
  await expect(loanRows(page)).toHaveCount(2);
  await expect(loanRows(page).filter({ hasText: "Prêté à Léa" }).getByTestId("pending-badge")).toBeVisible();

  // 2. Un emprunt pour un deck : la ligne du deck perd un proxy tout de suite, sur l'appareil.
  await nav.openDeck(page, "Hors ligne");
  await borrowFromDeckLine(page, awe.id, "Marc", 1);
  await expectPending(page, 2);
  await expect(detailLine(page, awe.id).getByTestId("deck-card-borrowed")).toHaveAttribute("data-count", "1");
  await expect(detailLine(page, awe.id)).toHaveAttribute("data-proxy-quantity", "1");
  expect((await readOutbox(page)).map((row) => row.type)).toEqual(["loan.create", "loan.create"]);

  // 3. Un refus hors ligne : « À archiver » est archivé sur l'appareil, puis on veut y mettre une carte empruntée de plus.
  await nav.openDeck(page, "À archiver");
  await (await deckAction(page, "deck-archive")).click();
  await expect(page.getByTestId("deck-archived-note")).toBeVisible();
  await expectPending(page, 3);
  const queued = (await readOutbox(page)).map((row) => row.type);
  await openLoans(page);
  await loanRows(page).filter({ hasText: "Emprunté à Zoé" }).getByTestId("loan-edit").click();
  const refused = loanForm(page);
  await expect(refused).toBeVisible();
  await expect(refused.getByTestId("loan-form-line-deck").locator("option:checked")).toContainText("plus assez de proxies");
  await quantityField(refused, "Awe").fill("2");
  await refused.getByTestId("loan-form-submit").click();
  await expect(refused.getByTestId("loan-form-error").or(refused.getByTestId("loan-form-problems"))).toBeVisible();
  await expect(loanForm(page)).toBeVisible();
  await expectPending(page, 3);
  expect((await readOutbox(page)).map((row) => row.type)).toEqual(queued); // le refus n'a rien mis en file
  await page.keyboard.press("Escape");
  await expect(loanForm(page)).toHaveCount(0);

  // 4. Le rechargement hors ligne garde la file et les deux miroirs.
  await page.reload();
  await expect(syncStatus(page)).toHaveAttribute("data-state", "offline");
  await expectPending(page, 3);
  await openLoans(page);
  await expect(loanRows(page)).toHaveCount(3);
  await nav.openDeck(page, "Hors ligne");
  await openDeckCardDetail(page, awe.id);
  await expect(detailLine(page, awe.id).getByTestId("deck-card-borrowed")).toHaveAttribute("data-count", "1");
  expect(syncCalls).toHaveLength(0);
  expect(await loansOf(api)).toHaveLength(1); // seul l'emprunt de départ est au serveur

  // 5. Le retour du réseau : un seul lot, aucun refus, les miroirs restent justes.
  await context.setOffline(false);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  expect(syncCalls).toHaveLength(1);
  expect(syncCalls[0].operations.map((entry) => entry.type)).toEqual(queued);
  const loans = await loansOf(api);
  expect(loans.map((loan) => loan.direction).sort()).toEqual(["in", "in", "out"]);
  const borrowed = loans.find((loan) => loan.direction === "in" && loan.lines[0].deck_id === deckId) as LoanRead;
  expect(borrowed.lines).toEqual([expect.objectContaining({ card_id: awe.id, quantity: 1, deck_id: deckId })]);
  expect((await api.get<DeckRead>(`/decks/${deckId}`)).cards[0]).toMatchObject({ quantity: 2, proxy_quantity: 1 });
  expect((await api.get<DeckRead>(`/decks/${archivedId}`)).archived_at).not.toBeNull();
  await expect(detailLine(page, awe.id).getByTestId("deck-card-borrowed")).toHaveAttribute("data-count", "1");
  await expect(detailLine(page, awe.id)).toHaveAttribute("data-proxy-quantity", "1");
  await expect(detailLine(page, awe.id)).toHaveAttribute("data-pending", "false");
  await openLoans(page);
  await expect(loanRows(page)).toHaveCount(3);
  await expect(page.getByTestId("pending-badge")).toHaveCount(0);
}

// --- D24 (v2.5.1) : une carte empruntée entre dans un deck en un geste -------------

/** Un emprunt sans deck, saisi avant l'ouverture de l'application. */
async function borrowUnassigned(api: Api, card: CardRef, quantity: number, language = "EN"): Promise<void> {
  const marc = await api.post<{ id: number }>("/joueurs", { name: "Marc" }, 201);
  await api.post(
    "/prets",
    { direction: "in", player: { player_id: marc.id }, lent_on: localDay(0), lines: [{ ...printing(card), language_code: language, quantity }] },
    201,
  );
}

export async function borrowedByPickerThenStock(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const aura = await cardInfo(api, CARDS.aura);
  await borrowUnassigned(api, aura, 2);
  const { id: deckId } = await api.post<{ id: number }>("/decks", { name: "Gangrel Emprunts", proxy_allowed: true }, 201);
  const lineOf = async () => (await api.get<DeckRead>(`/decks/${deckId}`)).cards[0];

  await openReady(nav, f);
  await nav.openDeck(page, "Gangrel Emprunts");
  if (!nav.desktop) await page.getByTestId("deck-card-add").click();
  const form = page.getByTestId("deck-card-form");
  await form.getByLabel("Rechercher une carte").fill("aura");
  await form.getByTestId("card-picker-option").filter({ hasText: CARDS.aura }).first().click();
  const lent = form.getByTestId("deck-card-form-borrowed");
  await expect(lent.getByTestId("deck-card-form-borrowed-source")).toContainText("Empruntée à Marc : 2 en EN");
  // Une autre langue que celle de l'emprunt : « Prendre » ramène le formulaire à la sienne.
  await chooseLanguage(form, "FR");
  await lent.getByTestId("deck-card-form-borrowed-take").click();
  await lent.getByRole("button", { name: "Ajouter : Dont empruntées" }).click();
  await form.getByTestId("deck-card-form-submit").click();
  await expect(form.getByTestId("deck-card-form-feedback")).toContainText("1 carte empruntée à Marc entre dans le deck");
  if (!nav.desktop) {
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("deck-card-form-sheet")).toHaveCount(0);
  }
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  expect(await lineOf()).toMatchObject({ quantity: 1, proxy_quantity: 0 });

  // Un proxy de plus, puis « Prendre dans la collection » propose l'exemplaire emprunté qui reste.
  await openDeckCardDetail(page, aura.id);
  await expect(page.getByTestId("deck-card-borrowed-option")).toBeVisible(); // sans proxy : la puce nomme le prêteur
  await page.getByTestId("deck-card-add-proxy").click();
  await expect(cardRow(page, aura.id)).toHaveAttribute("data-proxy-quantity", "1");
  await (await deckAction(page, "deck-take-stock")).click();
  const group = page.getByTestId("stock-serve-borrowed");
  await expect(group.getByTestId("stock-serve-borrowed-source")).toContainText("Empruntée à Marc · EN");
  await expect(page.getByTestId("deck-take-stock-apply")).toBeDisabled();
  await group.getByTestId("stock-serve-plus").click();
  await expect(page.getByTestId("stock-serve-summary")).toContainText("1 carte empruntée à Marc entre dans le deck");
  await page.getByTestId("deck-take-stock-apply").click();
  await expect(page.getByTestId("deck-take-stock-sheet")).toHaveCount(0);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  expect(await lineOf()).toMatchObject({ quantity: 2, proxy_quantity: 0 });
  const [loan] = await loansOf(api);
  expect(loan.lines.map((line) => [line.quantity, line.deck_id])).toEqual([[2, deckId]]);
}

export async function borrowedIntoCompleteDeck(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const byVekn = await vdbCatalog(api);
  // Un deck légal entièrement possédé : « Complet », sans autorisation de proxy, aucun libre.
  let first: number | null = null;
  const deckId = await newFullDeck(api, byVekn, "Deck complet", {
    proxyOf: (vekn) => {
      // Un vampire (VEKN 200000 et au-delà) : la crypte n'a pas de maximum, alors qu'une carte de
      // bibliothèque de plus en ferait 91 et rendrait le deck illégal, donc « En préparation ».
      if (vekn >= 200000) first ??= vekn;
      return 0;
    },
  });
  const card = byVekn(first as unknown as number);
  const lineOf = async () => (await api.get<DeckRead>(`/decks/${deckId}`)).cards.find((line) => line.card_id === card.id);
  const before = (await lineOf())?.quantity as number;
  expect(await statusOf(api, deckId)).toBe("active");
  await borrowUnassigned(api, card, 1);

  await openReady(nav, f, 75);
  await nav.openDeck(page, "Deck complet");
  const plus = cardRow(page, card.id).getByRole("button", { name: /^Ajouter un exemplaire de/ });
  await expect(plus).toHaveAttribute("data-plus", "choose");
  await plus.click();
  await expect(cardRow(page, card.id)).toHaveAttribute("data-quantity", String(before)); // rien pris d'office (D31)
  const chip = page.getByTestId("deck-card-borrowed-option");
  await expect(chip).toContainText("Empruntée à Marc · EN");
  await chip.click();
  await expect(page.getByTestId("deck-card-borrowed-entering")).toContainText("1 carte empruntée à Marc");
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  expect(await lineOf()).toMatchObject({ quantity: before + 1, proxy_quantity: 0 });
  expect((await api.get<DeckRead>(`/decks/${deckId}`)).proxy_allowed).toBe(false);
  expect(await statusOf(api, deckId)).toBe("active");
}

/**
 * D32, D33 : avec des proxies, « + Une carte empruntée » en remplace un, ici d'une autre langue que
 * l'emprunt ; le compteur de « Remplacer par une carte empruntée » est sans champ de saisie.
 */
export async function borrowedAddButton(f: Fixtures, nav: Lot14Nav): Promise<void> {
  const { page, api } = f;
  const aura = await cardInfo(api, CARDS.aura);
  const deckId = await newDeck(api, "Gangrel Proxies", aura, 2, 2);
  await borrowUnassigned(api, aura, 2, "FR");
  const linesOf = async () =>
    (await api.get<DeckRead>(`/decks/${deckId}`)).cards.map((line) => [line.language_code, line.quantity, line.proxy_quantity]).sort();

  await openReady(nav, f);
  await nav.openDeck(page, "Gangrel Proxies");
  await openDeckCardDetail(page, aura.id);
  await page.getByTestId("deck-card-add-borrowed").click();
  await expect(page.getByTestId("deck-card-borrowed-entering")).toContainText("1 carte empruntée à Marc entre dans le deck à la place d'un proxy");
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");
  // La quantité ne change pas : un proxy EN devient l'exemplaire FR emprunté.
  expect(await linesOf()).toEqual([["EN", 1, 1], ["FR", 1, 0]]);

  const toggle = page.getByTestId("deck-card-proxies-toggle");
  await expect(async () => {
    await openDeckCardDetail(page, aura.id);
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await expect(page.getByTestId("deck-card-borrow-existing")).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  const row = page.getByTestId("deck-card-borrow-existing");
  await expect(row.getByRole("spinbutton")).toHaveCount(0);
  await expect(row.getByTestId("deck-card-borrow-count")).toHaveText("1");
}
