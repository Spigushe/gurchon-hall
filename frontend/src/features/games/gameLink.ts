/**
 * Lecture d'un lien de partie envoyé par Master of the Night (Lot 20), en
 * fonctions pures. Un champ illisible reste vide sans annuler les autres ; une
 * liste abîmée est ignorée en entier (une liste tronquée désignerait le mauvais
 * deck).
 */
import { VDB_DECK_ID_PATTERN } from "../decks/import";

export interface DeckOrigin {
  /** `LocalDeck.id` (`ref=g-h:42`), et non une `DeckKey`. */
  gurchonId: number | null;
  vdbDeckId: string | null;
}

export interface GameLink {
  id: string | null;
  playedAt: string | null;
  playerCount: number | null;
  seat: number | null;
  vp: number | null;
  gameWin: boolean | null;
  origin: DeckOrigin;
  /** Identifiant VEKN → quantité ; `null` si absente ou abîmée. */
  deck: Map<number, number> | null;
}

export type GameLinkRead =
  | { kind: "none" }
  | { kind: "unsupported"; version: string }
  | { kind: "link"; link: GameLink };

const UTC_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/;

const intIn = (raw: string | null, min: number, max: number): number | null =>
  raw !== null && /^\d{1,3}$/.test(raw) && Number(raw) >= min && Number(raw) <= max ? Number(raw) : null;

const parseId = (raw: string | null): string | null => (raw !== null && /^[0-9a-f]{16}$/.test(raw) ? raw : null);

const parseInstant = (raw: string | null): string | null =>
  raw !== null && UTC_INSTANT.test(raw) && !Number.isNaN(Date.parse(raw)) ? raw : null;

function parseVp(raw: string | null, max: number): number | null {
  if (raw === null || !/^\d(\.[05])?$/.test(raw)) return null;
  return Number(raw) <= max ? Number(raw) : null;
}

function parseGameWin(raw: string | null): boolean | null {
  if (raw === "1") return true;
  return raw === "0" ? false : null;
}

function parseDeck(raw: string | null): Map<number, number> | null {
  if (!raw) return null;
  const deck = new Map<number, number>();
  for (const part of raw.split(";").filter(Boolean)) {
    const match = /^(\d{1,10})=(\d{1,3})$/.exec(part);
    if (!match || Number(match[2]) === 0) return null;
    const veknId = Number(match[1]);
    deck.set(veknId, (deck.get(veknId) ?? 0) + Number(match[2]));
  }
  return deck.size > 0 ? deck : null;
}

function parseOrigin(ref: string | null, vdb: string | null): DeckOrigin {
  const own = /^g-h:(\d{1,10})$/.exec(ref ?? "");
  const candidate = ref?.startsWith("vdb:") ? ref.slice(4) : vdb;
  return {
    gurchonId: own ? Number(own[1]) : null,
    vdbDeckId: candidate && VDB_DECK_ID_PATTERN.test(candidate) ? candidate : null,
  };
}

/** Lit la query d'un lien (ce qui suit le `?` du hash). */
export function parseGameLink(query: string): GameLinkRead {
  const params = new URLSearchParams(query);
  const version = params.get("v");
  if (params.get("action") !== "nouvelle" || version === null) return { kind: "none" };
  if (version !== "1") return { kind: "unsupported", version };
  const playerCount = intIn(params.get("joueurs"), 2, 5);
  const tableSize = playerCount ?? 5;
  return {
    kind: "link",
    link: {
      id: parseId(params.get("id")),
      // i18n-ignore: parameter of the game link protocol
      playedAt: parseInstant(params.get("le")),
      playerCount,
      seat: intIn(params.get("siege"), 1, tableSize),
      vp: parseVp(params.get("pv"), tableSize),
      gameWin: parseGameWin(params.get("gw")),
      origin: parseOrigin(params.get("ref"), params.get("vdb")),
      deck: parseDeck(params.get("deck")),
    },
  };
}

/** Query d'un lien de partie dans un texte collé, sinon `null`. */
export function gameLinkQueryOf(text: string): string | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  return gameLinkQueryOfHash(url.hash);
}

/** Query d'un lien de partie porté par un hash (`#/parties?action=nouvelle&v=…`), sinon `null`. */
export function gameLinkQueryOfHash(hash: string): string | null {
  const [path, query] = hash.slice(1).split("?");
  // i18n-ignore: route
  return path === "/parties" && query && parseGameLink(query).kind !== "none" ? query : null;
}
