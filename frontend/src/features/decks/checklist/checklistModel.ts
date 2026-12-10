import { cardLabel } from "../../../labels";
import type { InventoryKey } from "../../../offline/vtes";
import type { TakeLine } from "../../missing/missingCards";
import type { DeckTableRow, DeckTables } from "../deckTablesModel";

/**
 * Checklist d'assemblage d'un deck (Lot 17, P6), en fonctions pures : les
 * sections dans l'ordre des types de l'outil (`buildDeckTables`), et pour chaque
 * carte, une mention par part de ligne.
 *
 * - les exemplaires réels se prennent dans le rangement du deck (« Non rangé »
 *   jusqu'au Lot 15) ;
 * - les proxies portent « proxy », sauf ceux que des exemplaires libres couvrent
 *   ailleurs dans la collection : « libre dans Classeur bleu : 2 », et la page
 *   propose « Prendre au stock » avant l'impression.
 *
 * Les libres viennent de la même lecture que la page des manques limitée à ce
 * deck (`TakeLine`), si bien que les deux pages disent la même chose.
 */

export type ChecklistPartKind = "real" | "free" | "proxy";

export interface ChecklistPart {
  kind: ChecklistPartKind;
  /** Exemplaires de cette part : autant de cases. */
  count: number;
  /** Rangement où les prendre ; `null` pour un proxy. */
  where: string | null;
}

export interface ChecklistCard {
  cardId: number;
  /** « Theo Bell (G2) », le nom seul en bibliothèque. */
  label: string;
  quantity: number;
  parts: ChecklistPart[];
}

export interface ChecklistSection {
  key: string;
  title: string;
  total: number;
  cards: ChecklistCard[];
}

export interface Checklist {
  crypt: ChecklistSection;
  library: ChecklistSection[];
  libraryTotal: number;
  /** Des exemplaires libres couvrent des proxies : « Prendre au stock » a quelque chose à faire. */
  hasFree: boolean;
}

/** Texte de la mention d'une part (« Non rangé », « libre dans Classeur bleu : 2 », « proxy »). */
export function partText(part: ChecklistPart): string {
  if (part.kind === "proxy") return "proxy";
  if (part.kind === "free") return `libre dans ${part.where} : ${part.count}`;
  return part.where ?? "";
}

/** Les parts d'une carte : réels d'abord, puis libres ailleurs, puis proxies restants. */
export function partsOf(
  row: Pick<DeckTableRow, "quantity" | "proxyQuantity">,
  deckInventoryName: string,
  take: TakeLine | undefined,
  nameOf: (key: InventoryKey) => string,
): ChecklistPart[] {
  const parts: ChecklistPart[] = [];
  const real = row.quantity - row.proxyQuantity;
  if (real > 0) parts.push({ kind: "real", count: real, where: deckInventoryName });
  let proxies = row.proxyQuantity;
  for (const source of take?.from ?? []) {
    const count = Math.min(source.count, proxies);
    if (count <= 0) continue;
    parts.push({ kind: "free", count, where: nameOf(source.inventory) });
    proxies -= count;
  }
  if (proxies > 0) parts.push({ kind: "proxy", count: proxies, where: null });
  return parts;
}

function cardOf(
  row: DeckTableRow,
  deckInventoryName: string,
  takes: ReadonlyMap<number, TakeLine>,
  nameOf: (key: InventoryKey) => string,
): ChecklistCard {
  return {
    cardId: row.cardId,
    label: row.facts ? cardLabel(row.facts.card) : row.name,
    quantity: row.quantity,
    parts: partsOf(row, deckInventoryName, takes.get(row.cardId), nameOf),
  };
}

export function buildChecklist(
  tables: DeckTables,
  deckInventoryName: string,
  takes: ReadonlyMap<number, TakeLine>,
  nameOf: (key: InventoryKey) => string,
): Checklist {
  const build = (rows: readonly DeckTableRow[]) => rows.map((row) => cardOf(row, deckInventoryName, takes, nameOf));
  const crypt: ChecklistSection = {
    key: "crypt",
    title: "Crypte",
    total: tables.crypt.total,
    cards: build(tables.crypt.rows),
  };
  const library = tables.library.groups.map<ChecklistSection>((group) => ({
    key: group.key,
    title: group.label,
    total: group.total,
    cards: build(group.rows),
  }));
  const hasFree = [crypt, ...library].some((section) =>
    section.cards.some((card) => card.parts.some((part) => part.kind === "free")),
  );
  return { crypt, library, libraryTotal: tables.library.total, hasFree };
}
