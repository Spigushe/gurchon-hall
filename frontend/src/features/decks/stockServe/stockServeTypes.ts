import type {
  BorrowIntent,
  DeckCardInput,
  DeckCardKey,
  DeckStockServe,
  InventoryKey,
  ResourceKey,
  StockTransferLine,
} from "../../../offline/vtes";

/**
 * Types du service des cartes par la collection (lot Import VDB, A3) : ce que
 * l'import, la mise à jour depuis VDB et « Prendre dans la collection » ont en commun.
 * Le planificateur (`stockServePlan.ts`) est une fonction pure de ces types.
 */

/** Une impression d'une carte : langue × extension. */
export interface StockImpression {
  languageCode: string;
  cardSetId: number;
}

/** Une ligne de deck d'une carte à servir, telle qu'elle est une fois ses proxies entrants écrits. */
export interface NeedLine extends StockImpression {
  quantity: number;
  proxyQuantity: number;
  /** Proxies de la ligne que le formulaire peut remplacer par des exemplaires pris à la collection. */
  convertible: number;
  /** État de la ligne dans le deck aujourd'hui ; `null` pour une ligne neuve. */
  before: { quantity: number; proxyQuantity: number } | null;
}

/** Réels qu'un retrait rend à « Non rangé » avant les prises (carte refaite à la mise à jour). */
export interface ReleasedCopies extends StockImpression {
  count: number;
}

/** Une carte dont des proxies peuvent être servis par la collection. */
export interface StockNeed {
  cardId: number;
  /** « Theo Bell (G2) », le nom seul en bibliothèque. */
  label: string;
  /** Langue de la ligne d'aujourd'hui : première dans l'ordre des impressions proposées. */
  languageCode: string;
  /** Toutes les lignes du deck pour cette carte, une fois les copies entrantes écrites en proxy. */
  lines: NeedLine[];
  released: ReleasedCopies[];
}

/** Exemplaires libres d'une carte sous une impression, dans un rangement. */
export interface StockSource extends StockImpression {
  cardId: number;
  inventoryKey: InventoryKey;
  inventoryName: string;
  /** Rang d'affichage du rangement : « Non rangé » en tête. */
  inventoryRank: number;
  available: number;
}

/** Exemplaires empruntés sans deck d'un emprunt, pour une impression (D24) : hors des libres, proposés après eux. */
export interface BorrowedStockSource extends StockImpression {
  cardId: number;
  loan: ResourceKey;
  /** Le nom du prêteur. */
  lender: string;
  available: number;
}

/** Ce que le plan lit de la collection, à un instant. */
export interface StockSnapshot {
  unsorted: { key: InventoryKey; name: string };
  sources: readonly StockSource[];
  /** Cartes empruntées sans deck, l'emprunt le plus ancien d'abord. */
  borrowed?: readonly BorrowedStockSource[];
  /** Date de sortie de chaque extension, pour l'ordre des impressions. */
  releasedOn: ReadonlyMap<number, string | null>;
}

/** Compteurs de l'utilisateur, par `choiceKey` : carte, impression et rangement. */
export type StockChoices = Readonly<Record<string, number>>;

export interface StockServeInput {
  needs: readonly StockNeed[];
  snapshot: StockSnapshot;
  choices: StockChoices;
  /** Proxies que le deck garde hors des cartes servies (lignes non touchées). Le plan ne s'en sert plus depuis la révision de P12 : le serveur retire l'autorisation. */
  otherProxies: number;
}

export interface ImpressionCount extends StockImpression {
  count: number;
}

/** Ce qu'une carte devient : exemplaires pris par impression, déplacés par rangement, proxies restants. */
export interface ServedCard {
  cardId: number;
  label: string;
  taken: ImpressionCount[];
  moved: Array<{ inventoryName: string; count: number }>;
  /** Exemplaires empruntés qui entrent, par prêteur ; absent s'il n'y en a pas. */
  borrowed?: Array<{ lender: string; count: number }>;
  /** Proxies de la carte que le formulaire pouvait remplacer et qui restent. */
  remaining: number;
}

export interface StockServeSummary {
  /** Exemplaires pris à la collection. */
  taken: number;
  /** Exemplaires déplacés vers « Non rangé », par rangement d'origine. */
  moved: Array<{ inventoryName: string; count: number }>;
  /** Exemplaires empruntés qui entrent, par prêteur ; absent s'il n'y en a pas. */
  borrowed?: Array<{ lender: string; count: number }>;
  /** Proxies servables qui restent en proxy. */
  remaining: number;
}

export interface StockServePlan extends DeckStockServe {
  /** Lignes à écrire en proxy d'abord (étape 3), à fusionner dans `lines` ou `saved` du plan. */
  saved: DeckCardInput[];
  dropped: DeckCardKey[];
  transfers: StockTransferLine[];
  takes: DeckCardInput[];
  /** Les emprunts à mettre dans le deck, les lignes les comptant en proxy ; absent s'il n'y en a pas. */
  borrows?: BorrowIntent[];
  cards: ServedCard[];
  summary: StockServeSummary;
}
