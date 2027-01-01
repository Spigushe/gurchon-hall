import { expect, type BrowserContext, type Page } from "@playwright/test";
import { execFile } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { openAppAt, openTournamentForm } from "./play";
import { cardInfo, expectCatalogDownloaded, expectPending, expectSynced, openDeckCardDetail, syncStatus, CARDS } from "./app";
import { backendPython, sqliteUrl, type Api } from "./backend";
import { BACKEND_DIR } from "./env";
import { expectNoHorizontalOverflow } from "./overflow";
import { deckAction } from "./deckMenu";
import { DRAWN, drawnPhoto } from "./scan";

/**
 * Les écrans contrôlés contre le débordement et le chevauchement de colonnes (recette v2.5.1, T21),
 * remplis de données longues, et parcourus aux largeurs demandées par
 * `tests/e2e-real/overflow.spec.ts` (390 et 320 px) et `tests/e2e-desktop-real/overflow.spec.ts`
 * (1440 px). Le parcours (`walkScreens`) sert aussi à la comparaison d'images avec des données
 * ordinaires (`tests/visual-baseline/css-compare.spec.ts`).
 */

const execFileAsync = promisify(execFile);

/** 60 caractères sans espace : le cas qui débordait de la colonne « Qui ». */
const LONG_WORD = "Maximiliennedelarochefoucauldmontmorencylavalsaintsimonxyzab";
const LONG_PHRASE = "Jean Baptiste Alexandre de la Rochefoucauld Montmorency Laval";
const LONG_CARD = "La Très Longue Assemblée Extraordinaire des Anciens de la Camarilla";
/** Un vampire au nom long et à sept disciplines. */
const LONG_VAMPIRE = "Alexandra Maximilienne de la Rochefoucauld, The Callous Tyrant";
const LONG_SET = "Extension anniversaire des nuits interminables et des chroniques oubliées du Sabbat";
/** Les textes et la carte d'un parcours. */
export interface ScreenData {
  card: (api: Api) => Promise<Card>;
  cardSearch: string;
  catalogSize: number;
  /** Les vampires du deck : sans eux, la table de la crypte n'est pas contrôlée. */
  vampires: (api: Api) => Promise<Card[]>;
  /** La première personne est celle qu'on choisit dans les feuilles et qu'on lit sur les lignes. */
  people: [string, string];
  displayName: string;
  inventory: string;
  venues: [{ name: string; city: string }, { name: string; city: string }];
  decks: [string, string];
  notes: string;
}

/** Données longues : les noms de personnes le sont toujours, les autres textes avec ou sans espace. */
function longData(word: string): ScreenData {
  return {
    card: importLongCard,
    cardSearch: "Longue Assemblée",
    catalogSize: 12,
    vampires: async (api) => [await cardInfo(api, CARDS.tarbaby), await cardInfo(api, LONG_VAMPIRE)],
    people: [LONG_WORD, LONG_PHRASE],
    displayName: word,
    inventory: `Classeur ${word}`,
    venues: [
      { name: `Club ${word}`, city: LONG_PHRASE },
      { name: `${LONG_PHRASE} Espace ludique associatif`, city: "Saint-Remy-en-Bouzemont-Saint-Genest-et-Isson" },
    ],
    decks: [`Deck ${word}`, `${LONG_PHRASE} et sa longue suite de vampires anciens`],
    notes: `À rendre après la finale, pochettes comprises : ${word} ${word}`,
  };
}

export interface Card {
  id: number;
  latest_card_set_id: number;
}

/** Ajoute au catalogue de la base du test une carte et un vampire au nom long, d'une extension au nom long. */
async function importLongCard(api: Api): Promise<Card> {
  const fixtures = path.join(BACKEND_DIR, "tests", "fixtures");
  const read = <T>(file: string) => JSON.parse(readFileSync(path.join(fixtures, file), "utf-8")) as T[];
  const cards = read<{ id: number; printed_name: string; types: string[]; prints: object[]; disciplines?: string[] }>(
    "krcg_vtes.json",
  );
  const set = { id: 399999, code: "NUITS" };
  cards.push({
    ...cards.find((card) => card.printed_name === CARDS.awe)!,
    id: 109999,
    printed_name: LONG_CARD,
    types: ["Master"],
    prints: [{ set, occurrences: [] }],
  });
  cards.push({
    ...cards.find((card) => card.printed_name === "Aaradhya, The Callous Tyrant")!,
    id: 209999,
    printed_name: LONG_VAMPIRE,
    disciplines: ["ANI", "AUS", "DOM", "FOR", "OBF", "POT", "PRE"],
    prints: [{ set, occurrences: [] }],
  });
  const dir = `${api.dbFile}.long-catalog`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "vtes.json"), JSON.stringify(cards), "utf-8");
  writeFileSync(
    path.join(dir, "expansions.json"),
    JSON.stringify([...read<object>("krcg_expansions.json"), { ...set, name: LONG_SET, company: "BCP", release_date: "2025-01-01", bundles: {} }]),
    "utf-8",
  );
  copyFileSync(path.join(fixtures, "vteslibmeta_sample.csv"), path.join(dir, "vteslibmeta.csv"));
  try {
    await execFileAsync(backendPython(), [path.join("scripts", "import_catalog.py"), "--from-dir", dir], {
      cwd: BACKEND_DIR,
      env: { ...process.env, DATABASE_URL: sqliteUrl(api.dbFile), PYTHONIOENCODING: "utf-8" },
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return cardInfo(api, LONG_CARD);
}

const printing = (card: Card) => ({ card_id: card.id, language_code: "EN", card_set_id: card.latest_card_set_id });

export async function seedScreens(api: Api, data: ScreenData) {
  const long = await data.card(api);
  const awe = await cardInfo(api, CARDS.awe);
  const post = async <T = { id: number }>(route: string, body: unknown, status = 201) => api.post<T>(route, body, status);

  await api.patch("/moi", { display_name: data.displayName });
  const binder = await post("/inventaires", { name: data.inventory, kind: "binder", icon: "books", color: "green" });
  const unsorted = (await api.get<Array<{ id: number; kind: string }>>("/inventaires")).find((entry) => entry.kind === "unsorted")!;
  for (const [card, quantity, inventory] of [
    [long, 4, binder.id],
    [long, 3, unsorted.id],
    [awe, 4, binder.id],
  ] as const) {
    await post("/stock", { ...printing(card), quantity_owned: quantity, inventory: { inventory_id: inventory }, notes: data.notes });
  }
  const word = await post("/joueurs", { name: data.people[0] });
  const phrase = await post("/joueurs", { name: data.people[1] });
  for (const venue of data.venues) await post("/lieux", venue);

  // Un deck à proxies : un emprunt y sert la carte suivie, les autres proxies restent « à prendre ».
  const deck = await post("/decks", { name: data.decks[0], proxy_allowed: true, notes: data.notes });
  await post(`/decks/${deck.id}/cartes`, { ...printing(long), quantity: 4, proxy_quantity: 3 });
  for (const vampire of await data.vampires(api)) {
    await post(`/decks/${deck.id}/cartes`, { ...printing(vampire), quantity: 2, proxy_quantity: 2 });
  }
  await post("/decks", { name: data.decks[1] });

  const day = "2026-01-10";
  const fromBinder = { inventory: { inventory_id: binder.id } };
  const loan = (direction: "out" | "in", player: number, lines: object[]) =>
    post("/prets", { direction, player: { player_id: player }, lent_on: day, due_on: "2026-02-01", notes: data.notes, lines });
  const lines = [
    { ...printing(long), quantity: 1, ...fromBinder },
    { ...printing(awe), quantity: 1, ...fromBinder },
  ];
  await loan("out", word.id, lines);
  await loan("out", phrase.id, lines);
  await loan("in", word.id, [{ ...printing(long), quantity: 1, deck: { deck_id: deck.id } }]);
  await loan("in", phrase.id, [{ ...printing(awe), quantity: 2 }]);
  // Empruntée sans deck : proposée « Empruntée à … » par « Prendre dans la collection ».
  await loan("in", phrase.id, [{ ...printing(long), quantity: 1 }]);
  // Deux prêts clos pour le journal.
  for (const player of [word, phrase]) {
    const closed = await loan("out", player.id, [{ ...printing(awe), quantity: 1, ...fromBinder }]);
    await post(`/prets/${closed.id}/retours`, { returned_on: "2026-01-20", lines: [{ ...printing(awe), quantity: 1, ...fromBinder }] }, 200);
  }
  return { long, awe, binder, unsorted, deck, word, fromBinder, loan };
}

type Fixtures = { page: Page; context: BrowserContext; api: Api };

/** A scanned card already read, written in the local database: the reading has its own test (`lot22-scan`). */
async function seedScan(page: Page, card: Card): Promise<void> {
  await page.evaluate(async ({ id, cardSetId }) => {
    const names = (await indexedDB.databases()).map(({ name }) => name ?? "");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(names.find((name) => name.endsWith("-scans"))!);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const reading = { cardIds: [id], cardSetId, setSure: false, languageCode: null };
    const row = { id: "scan", takenAt: Date.now(), photo: null, status: "read", reading, shot: { capture: "auto" }, sentAt: null };
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("scans", "readwrite");
      transaction.objectStore("scans").put(row);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    db.close();
  }, { id: card.id, cardSetId: card.latest_card_set_id });
  // Dexie remembers the empty list already read: written without it, the card shows after a reload.
  await page.reload();
  await expect(page.getByRole("navigation").first()).toBeVisible();
}

/** Parcourt les écrans d'une base remplie par `seedScreens` ; `check` est appelé sur chacun. */
export async function walkScreens(
  { page, context, api }: Fixtures,
  data: ScreenData,
  { long, awe, binder, unsorted, deck, word, fromBinder, loan }: Awaited<ReturnType<typeof seedScreens>>,
  desktop: boolean,
  check: (screen: string) => Promise<void>,
): Promise<void> {
  const [person] = data.people;
  const visit = async (hash: string, ready: string, screen: string) => {
    await page.evaluate((target) => {
      window.location.hash = target;
    }, hash);
    await expect(page.getByTestId(ready).first()).toBeVisible();
    await check(screen);
  };
  const closeSheet = async (testId: string) => {
    await page.keyboard.press("Escape");
    await expect(page.getByTestId(testId)).toHaveCount(0);
  };

  // A tester's account opens the study of the scan, with a photo to show.
  await api.setRole("tester");
  const photo = (await drawnPhoto(page, DRAWN.aura)).buffer.toString("base64");
  await api.put("/etude/photos/0f8f8b8e-1111-4222-8333-444444444444", {
    photo,
    card_id: long.id,
    card_set_id: long.latest_card_set_id,
    conditions: ["angle", "set-not-listed"],
    note: data.notes.slice(0, 200),
    capture: "auto",
    zoom: 2.5,
    straightened: -12.5,
    device: "SM-S918B",
    browser: "Chrome 143",
  });

  await openAppAt(page, desktop);
  await expectCatalogDownloaded(page, data.catalogSize);
  await expectSynced(page);

  await visit("#/collection", "stock-entry", "Collection, tout");
  await visit(`#/collection?rangement=${unsorted.id}`, "stock-entry", "Collection, Non rangé");
  await visit(`#/collection?rangement=${binder.id}`, "stock-entry", "Collection, un rangement");

  await visit("#/collection?rangement=prets", "loan", "Mes prêts");
  await expect(page.getByTestId("loan-title").filter({ hasText: person }).first()).toBeVisible();

  await page.getByTestId("loan-new-out").click();
  const form = page.getByTestId("loan-form");
  await form.getByTestId("loan-form-person-input").fill(person.slice(0, 3));
  await expect(form.getByTestId("loan-form-person-option").first()).toBeVisible();
  await check("feuille de prêt, suggestions de personnes");
  await form.getByTestId("loan-form-person-option").first().click();
  await form.getByTestId("loan-form-source").selectOption({ label: data.inventory });
  await form.getByTestId("loan-form-lendable-option").and(page.locator(`[data-card-id="${long.id}"]`)).click();
  await expect(form.getByTestId("loan-form-line")).toHaveCount(1);
  await form.getByTestId("loan-form-notes").fill(data.notes);
  await check("feuille de prêt remplie");
  await closeSheet("loan-form");

  await page.getByTestId("loan-new-in").click();
  await form.getByTestId("loan-form-borrow-picker").locator("input").first().fill(data.cardSearch);
  await form.getByTestId("card-picker-option").first().click();
  await expect(form.getByTestId("loan-form-borrow-card")).toBeVisible();
  await check("feuille d'emprunt, carte choisie");
  await closeSheet("loan-form");

  await visit("#/collection?rangement=prets&vue=journal", "journal-row", "journal des prêts");

  await seedScan(page, long);
  await visit("#/collection?rangement=a-valider", "scan-item", "Lectures à valider");
  await page.getByTestId("scan-correct").click();
  await expect(page.getByTestId("scan-chosen")).toBeVisible();
  await check("correction d'une carte scannée");
  await closeSheet("scan-correction");

  await visit(`#/decks/id:${deck.id}`, "deck-page", "détail d'un deck");
  await expect(page.getByTestId("deck-card").first()).toBeVisible();
  await openDeckCardDetail(page, long.id);
  await expect(page.getByTestId("deck-tables-crypt").getByTestId("deck-card")).toHaveCount((await data.vampires(api)).length);
  await check("détail d'une ligne avec carte empruntée");
  await page.getByTestId("deck-card-return-toggle").click();
  await expect(page.getByTestId("deck-card-return-loan-name")).toContainText(person);
  await check("« Rendre » depuis la ligne du deck");
  await page.getByTestId("deck-card-return-cancel").click();
  await page.getByTestId("deck-card-proxies-toggle").click();
  await expect(page.getByTestId("deck-card-take-stock")).toBeVisible();
  await check("« Remplacer des proxies » déplié");
  await page.getByTestId("deck-card-take-stock").click();
  await expect(page.getByTestId("stock-serve-card").first()).toBeVisible();
  await expect(page.getByTestId("stock-serve-borrowed-source").first()).toContainText(data.people[1]);
  await check("« Prendre dans la collection » d'une carte");
  await closeSheet("stock-serve-card");
  await (await deckAction(page, "deck-take-stock")).click();
  await expect(page.getByTestId("stock-serve-card").first()).toBeVisible();
  await check("« Prendre dans la collection » du deck");
  await closeSheet("stock-serve-card");

  await visit("#/carnet", "notebook-player", "Carnet, adversaires");
  if (!desktop) {
    await page.getByTestId("notebook-tabs").locator("label").nth(1).click();
    await expect(page.getByTestId("notebook-venue").first()).toBeVisible();
    await check("Carnet, lieux");
  }
  await visit("#/tournois", desktop ? "tournaments-new-desktop" : "tournament-add", "Tournois");
  await openTournamentForm(page, desktop);
  if (!desktop) await page.getByTestId("tournament-form-more-toggle").click();
  await expect(page.getByTestId("tournament-form-player-count")).toBeVisible();
  await check("nouveau tournoi, compteurs affichés");
  await closeSheet("tournament-form");

  await visit("#/compte", "account-study-row", "Compte");

  await visit("#/etude", "study-photo", "étude du scan");
  await page.getByTestId("study-benches").locator("..").locator("summary").click();
  await check("étude du scan, bancs de mesure");
  await page.getByTestId("study-edit").click();
  await expect(page.getByTestId("study-card")).toContainText(/\w+ : \w|\w+: \w/);
  await check("étiquette d'une photo de l'étude");
  await closeSheet("study-label");

  // Un refus au motif long : hors ligne, un prêt depuis le classeur ; entre-temps, un autre
  // appareil a prêté les exemplaires restants. Le motif nomme la carte, l'extension et le rangement.
  await page.evaluate(() => {
    window.location.hash = "#/collection?rangement=prets";
  });
  await expect(page.getByTestId("loans-view")).toBeVisible();
  await context.setOffline(true);
  await expect(syncStatus(page)).toHaveAttribute("data-state", "offline");
  await page.getByTestId("loan-new-out").click();
  await form.getByTestId("loan-form-person-input").fill(person);
  await form.getByTestId("loan-form-source").selectOption({ label: data.inventory });
  await form.getByTestId("loan-form-lendable-option").and(page.locator(`[data-card-id="${long.id}"]`)).click();
  await page.getByTestId("loan-form-submit").click();
  await expect(form).toHaveCount(0);
  await expectPending(page, 1);
  await loan("out", word.id, [{ ...printing(long), quantity: 2, ...fromBinder }, { ...printing(awe), quantity: 1, ...fromBinder }]);
  await page.evaluate(() => {
    window.location.hash = "#/synchronisation";
  });
  // Le nom de la personne arrive après la ligne : l'attendre avant de mesurer.
  await expect(page.getByTestId("pending-operation")).toContainText(person);
  await check("Synchronisation, en attente");
  await context.setOffline(false);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "1");
  await expect(page.getByTestId("rejection-reason").first()).toContainText(/\d/);
  await expect(page.getByTestId("rejected-description").first()).toContainText(person);
  await check("Synchronisation, refus au motif long");
}

/** Remplit la base de données longues et contrôle chaque écran aux largeurs données. */
export async function checkScreensForOverflow(
  fixtures: Fixtures,
  widths: number[],
  { wordless = false }: { wordless?: boolean } = {},
): Promise<void> {
  const { page } = fixtures;
  const data = longData(wordless ? LONG_WORD : LONG_PHRASE);
  const seeded = await seedScreens(fixtures.api, data);
  const height = page.viewportSize()!.height;
  await walkScreens(fixtures, data, seeded, widths[0] >= 1024, async (screen) => {
    for (const width of widths) {
      await page.setViewportSize({ width, height });
      await expectNoHorizontalOverflow(page, screen);
    }
    await page.setViewportSize({ width: widths[0], height });
  });
}
