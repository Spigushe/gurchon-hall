import { formatDate } from "../../i18n/format";
import { t } from "../../i18n/translate";
import type { OutboxEntry } from "../../offline/core";
import type { DeckArchetype, LocalDeck, VtesOperation } from "../../offline/vtes";
import { DECK_ARCHETYPE_LABELS } from "../../offline/vtes";
import type { DeckShareRead } from "./shareApi";

/**
 * Règles de la feuille de partage et de « Listes partagées » (Lot 13, D2), en
 * fonctions pures pour être testées sans monter l'écran.
 */

/** L'adresse publique d'une liste : l'origine de la PWA, puis le jeton dans le hash (P6). */
export function shareLink(origin: string, token: string): string {
  return `${origin}/#/liste/${token}`;
}

/** « Vivant » ou « Figé ». */
export function kindLabel(share: Pick<DeckShareRead, "kind">): string {
  return t(share.kind === "live" ? "share.live" : "share.frozen");
}

/** « Vivant · créé le 20 novembre 2026 », « Figé · v3 · 20 novembre 2026 », « Figé · liste du 20 novembre 2026 ». */
export function shareMeta(share: DeckShareRead): string {
  const day = formatDate(new Date(share.created_at), { day: "numeric", month: "long", year: "numeric" });
  if (share.kind === "live") return t("share.createdOn", { date: day });
  return share.deck_version_number !== null
    ? t("share.versionDay", { version: share.deck_version_number, date: day })
    : t("share.listOfDay", { date: day });
}

/** Nom d'un deck pour l'écran : « Banu Princes#1234 ». */
export function deckLabel(deck: { name: string; discriminator: string }): string {
  return `${deck.name}#${deck.discriminator}`;
}

type Entry = OutboxEntry<VtesOperation>;

/**
 * Opérations en attente qui touchent la liste de ce deck : sa création, sa
 * modification, ses lignes. Un deck se désigne par son identifiant serveur ou
 * par la référence client de sa création, qui reste dans la file après coup.
 */
export function pendingOperationsOnDeck(entries: readonly Entry[], deck: Pick<LocalDeck, "id" | "clientRef">): number {
  const matches = (ref: { deck_id?: number | null; client_ref?: string | null } | undefined): boolean =>
    ref !== undefined &&
    ((deck.id !== null && ref.deck_id === deck.id) ||
      (deck.clientRef !== null && ref.client_ref === deck.clientRef));
  let count = 0;
  for (const { operation } of entries) {
    switch (operation.type) {
      case "deck.create":
        if (deck.clientRef !== null && operation.client_ref === deck.clientRef) count += 1;
        break;
      case "deck.update":
      case "deck.delete":
      case "deck_card.upsert":
      case "deck_card.delete":
      case "deck_card.reprint":
        if (matches(operation.deck)) count += 1;
        break;
      default:
        break;
    }
  }
  return count;
}

/** Ce qui retient la création d'un figé tant que la file a des opérations sur le deck (P4). */
export function freezeBlockedMessage(pending: number): string | null {
  if (pending <= 0) return null;
  return t("share.freezeBlocked", { count: pending });
}

export interface SharePreview {
  name: string;
  archetype: string | null;
  author: string | null;
  /** `null` : notes masquées ; sinon le texte que la page montrera (vide si le deck n'en a pas). */
  notes: string | null;
}

/** Ce que la page publique montrera (P2) : nom, archétype et auteur toujours, notes si la case est cochée. */
export function sharePreview(
  deck: Pick<LocalDeck, "name" | "archetype" | "notes">,
  username: string | null,
  showNotes: boolean,
): SharePreview {
  return {
    name: deck.name,
    archetype: deck.archetype ? DECK_ARCHETYPE_LABELS[deck.archetype as DeckArchetype] : null,
    author: username,
    notes: showNotes ? (deck.notes ?? "") : null,
  };
}

export interface ShareGroup {
  deck: DeckShareRead["deck"];
  shares: DeckShareRead[];
}

export interface GroupedShares {
  /** Liens des decks non supprimés, groupés par deck, dans l'ordre d'arrivée (du plus récent lien au plus ancien). */
  groups: ShareGroup[];
  /** Liens des decks supprimés, rangés à part : ils se purgent à l'unité ou ensemble (P5 amendée à F). */
  deleted: DeckShareRead[];
}

export function groupShares(shares: readonly DeckShareRead[]): GroupedShares {
  const groups = new Map<number, ShareGroup>();
  const deleted: DeckShareRead[] = [];
  for (const share of shares) {
    if (share.deck.deleted_at !== null) {
      deleted.push(share);
      continue;
    }
    const group = groups.get(share.deck.id);
    if (group) group.shares.push(share);
    else groups.set(share.deck.id, { deck: share.deck, shares: [share] });
  }
  return { groups: [...groups.values()], deleted };
}

export type PurgeKind = "selected" | "deleted_decks" | "all";

/** Texte de la confirmation d'une purge, avec le nombre de liens visés. */
export function purgeConfirmation(kind: PurgeKind, count: number): { question: string; confirm: string } {
  switch (kind) {
    case "selected":
      return { question: t("share.purgeSelectedQuestion", { count }), confirm: t("share.purgeConfirm", { count }) };
    case "deleted_decks":
      return { question: t("share.purgeDeletedQuestion", { count }), confirm: t("share.purgeConfirm", { count }) };
    case "all":
      return { question: t("share.purgeAllQuestion", { count }), confirm: t("share.purgeAllConfirm", { total: count }) };
  }
}

/** Retour d'une purge réussie. */
export function purgedMessage(revoked: number): string {
  return revoked === 0 ? t("share.purgedNone") : t("share.purged", { count: revoked });
}

/**
 * Phrase de la confirmation de suppression d'un deck (P5) : ses liens vivants
 * tombent avec lui, ses figés restent publics jusqu'à une purge. `shares` est
 * `null` hors ligne ou tant que la lecture n'est pas revenue : une phrase
 * prudente, sans nombre.
 */
export function deleteSharesNote(shares: readonly DeckShareRead[] | null): string {
  if (shares === null) {
    return t("share.deleteNoteUnknown");
  }
  const frozen = shares.filter((share) => share.kind === "frozen").length;
  const live = shares.length - frozen;
  const parts: string[] = [];
  if (frozen > 0) parts.push(t("share.deleteNoteFrozen", { count: frozen }));
  if (live > 0) parts.push(t("share.deleteNoteLive", { count: live }));
  return parts.join(" ");
}

/** Ce qui grise « Partager », ou `null` : en ligne seulement (P4), et un deck déjà connu du serveur. */
export function shareBlockedReason(deck: Pick<LocalDeck, "id">, online: boolean): string | null {
  if (!online) return t("share.shareNeedsNetwork");
  if (deck.id === null) return t("share.deckNotSynced");
  return null;
}
