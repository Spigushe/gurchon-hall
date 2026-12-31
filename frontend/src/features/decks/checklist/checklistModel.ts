import { cardLabel } from "../../../labels";
import type { DeckTableRow, DeckTables } from "../deckTablesModel";
import type { FreeShare } from "./checklistSource";
import { t } from "../../../i18n/translate";

/**
 * Checklist d'assemblage d'un deck (Lot 17, P6), en fonctions pures : les
 * sections dans l'ordre des types de l'outil (`buildDeckTables`), et pour chaque
 * carte, une part par nature d'exemplaires (aucune mention à côté des cases) :
 *
 * - « real » : exemplaires réels, déjà dans le deck (cases grisées) ;
 * - « free » : proxies qu'un exemplaire libre de la collection pourrait remplacer
 *   (cases « in-collection ») ;
 * - « proxy » : le reste, à se procurer (cases vides).
 *
 * Les libres viennent de `freeCover` (checklistSource.ts).
 */

export type ChecklistPartKind = "real" | "free" | "proxy";

export interface ChecklistPart {
  kind: ChecklistPartKind;
  /** Exemplaires de cette part : autant de cases. */
  count: number;
  /** Part « free » seulement : où sont les exemplaires libres qui la couvrent (autant que de cases). */
  where?: FreeShare[];
}

export interface ChecklistCard {
  cardId: number;
  /** « Theo Bell (G2) », le nom seul en bibliothèque. */
  label: string;
  quantity: number;
  /** Disponible en impression à la demande (statut inconnu ou absent : `false`, aucune mention). */
  pod: boolean;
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
}

/** Les `limit` premiers exemplaires de la répartition par rangement. */
function takeShares(shares: readonly FreeShare[], limit: number): FreeShare[] {
  const taken: FreeShare[] = [];
  let left = limit;
  for (const share of shares) {
    const count = Math.min(share.count, left);
    if (count <= 0) break;
    taken.push({ ...share, count });
    left -= count;
  }
  return taken;
}

/** « Classeur bleu : 2 · Non rangé : 1 » */
export const describeShares = (shares: readonly FreeShare[]) =>
  shares.map((share) => t("decks.share", { name: share.name, total: share.count })).join(" · ");

/** Les parts d'une carte : réels d'abord, puis libres ailleurs, puis proxies restants. */
export function partsOf(
  row: Pick<DeckTableRow, "quantity" | "proxyQuantity">,
  free: number | undefined,
  where: readonly FreeShare[] = [],
): ChecklistPart[] {
  const parts: ChecklistPart[] = [];
  const real = row.quantity - row.proxyQuantity;
  if (real > 0) parts.push({ kind: "real", count: real });
  let proxies = row.proxyQuantity;
  const covered = Math.min(free ?? 0, proxies);
  if (covered > 0) parts.push({ kind: "free", count: covered, where: takeShares(where, covered) });
  proxies -= covered;
  if (proxies > 0) parts.push({ kind: "proxy", count: proxies });
  return parts;
}

function cardOf(
  row: DeckTableRow,
  free: ReadonlyMap<number, number>,
  podIds: ReadonlySet<number> | null,
  where: ReadonlyMap<number, readonly FreeShare[]>,
): ChecklistCard {
  return {
    cardId: row.cardId,
    label: row.facts ? cardLabel(row.facts.card) : row.name,
    quantity: row.quantity,
    pod: podIds !== null && (row.facts?.card.cardSetIds.some((id) => podIds.has(id)) ?? false),
    parts: partsOf(row, free.get(row.cardId), where.get(row.cardId)),
  };
}

export function buildChecklist(
  tables: DeckTables,
  free: ReadonlyMap<number, number>,
  podIds: ReadonlySet<number> | null,
  where: ReadonlyMap<number, readonly FreeShare[]> = new Map(),
): Checklist {
  const build = (rows: readonly DeckTableRow[]) => rows.map((row) => cardOf(row, free, podIds, where));
  const crypt: ChecklistSection = {
    key: "crypt",
    title: t("decks.crypt"),
    total: tables.crypt.total,
    cards: build(tables.crypt.rows),
  };
  const library = tables.library.groups.map<ChecklistSection>((group) => ({
    key: group.key,
    title: group.label,
    total: group.total,
    cards: build(group.rows),
  }));
  return { crypt, library, libraryTotal: tables.library.total };
}
