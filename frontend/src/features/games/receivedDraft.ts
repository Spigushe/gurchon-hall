/**
 * Ce que le formulaire fait d'une partie reçue (Lot 20, P6, P7, P11), hors React.
 */
import { DuplicateRefError, foldText } from "../../offline/core";
import {
  findByKey,
  GAME_WIN_MINIMUM_VP,
  type DeckKey,
  type GameInput,
  type LocalDeck,
  type LocalVenue,
  type ResourceKey,
  type VtesActions,
} from "../../offline/vtes";
import { toLocalInput } from "./gameFormat";
import { applyDraftChanges, type GameDraft } from "./gameFormModel";
import type { GameLink } from "./gameLink";
import type { DeckMatch } from "./gameLinkDeck";
import { t } from "../../i18n/translate";

export interface ReceivedInfo {
  link: GameLink;
  /** Rapprochement calculé à l'ouverture. */
  match: DeckMatch;
}

/** `jeu-<id>` (P7) ; `undefined` sans identifiant, un UUID est alors tiré. */
export const receivedClientRef = (link: Pick<GameLink, "id">): string | undefined =>
  link.id === null ? undefined : `jeu-${link.id}`;

export const MASTER_VENUE = "Master of the Night";
/** Lieu proposé mais pas encore créé : il ne l'est qu'à l'enregistrement. */
export const PENDING_VENUE: ResourceKey = "ref:lieu-a-creer";

export function venueLabel(venues: LocalVenue[], key: ResourceKey | null): string {
  if (key === null) return t("games.noVenue");
  if (key === PENDING_VENUE) return t("games.venueToCreate", { name: MASTER_VENUE });
  return findByKey(venues, key)?.name ?? t("games.unknownVenue");
}

/** Un GW sous le minimum de VP est incohérent : il est tenu pour non reçu. */
function receivedGameWin({ vp, gameWin }: GameLink): boolean | null {
  return gameWin === true && vp !== null && vp < GAME_WIN_MINIMUM_VP ? null : gameWin;
}

/** Le brouillon d'une partie reçue : ce que le lien ne dit pas reste vide, sauf le lieu. */
export function receivedDraft(venues: LocalVenue[], { link, match }: ReceivedInfo): GameDraft {
  const venue = venues.find((item) => foldText(item.name.trim()) === foldText(MASTER_VENUE));
  const draft: GameDraft = {
    playedAt: toLocalInput(link.playedAt ?? new Date()),
    venueKey: venue?.key ?? PENDING_VENUE,
    tournamentKey: null,
    roundType: "casual",
    roundNumber: null,
    playerCount: link.playerCount ?? 5,
    deckKey: match.deck?.key ?? null,
    seat: link.seat,
    vp: link.vp,
    gameWin: receivedGameWin(link),
    opponents: [],
    notes: "",
    meNotes: null,
  };
  return applyDraftChanges(draft, {});
}

/** Sans deck reconnu, les trois plus proches en tête du choix ; tous restent proposés. */
export function withCandidatesFirst(decks: LocalDeck[], received: ReceivedInfo | undefined): LocalDeck[] {
  if (!received || received.match.deck) return decks;
  const keys = received.match.candidates.slice(0, 3).map((candidate) => candidate.deck.key);
  const first = keys.flatMap((key) => decks.filter((deck) => deck.key === key));
  return [...first, ...decks.filter((deck) => !keys.includes(deck.key))];
}

/** La liste jouée et la référence client d'une partie reçue (rien pour les autres). */
export function receivedInput(
  received: ReceivedInfo | undefined,
  deckKey: DeckKey | null,
  freshRef: boolean,
): Pick<GameInput, "playedDecklist" | "clientRef"> {
  if (!received) return {};
  const { played } = received.match;
  const clientRef = freshRef ? undefined : receivedClientRef(received.link);
  return {
    ...(played && deckKey !== null ? { playedDecklist: played } : {}),
    ...(clientRef ? { clientRef } : {}),
  };
}

/** La référence du lien a déjà servi sur cet appareil. */
export const REF_TAKEN = "ref-taken";

/** Crée la partie, et d'abord le lieu proposé s'il a été gardé. */
export async function createFromForm(
  actions: Pick<VtesActions, "ensureVenue" | "createGame">,
  input: GameInput,
): Promise<ResourceKey | typeof REF_TAKEN> {
  const venue = input.venue === PENDING_VENUE ? (await actions.ensureVenue(MASTER_VENUE)).key : input.venue;
  try {
    return (await actions.createGame({ ...input, venue })).key;
  } catch (error) {
    if (input.clientRef && error instanceof DuplicateRefError) return REF_TAKEN;
    throw error;
  }
}
