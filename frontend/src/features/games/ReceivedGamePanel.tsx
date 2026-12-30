import type { DeckKey, LocalDeck, LocalGame, LocalTournament } from "../../offline/vtes";
import { versionChanges, type VersionChange } from "../decks/deckVersionModel";
import { decklistOf, sameDecklist, type Decklist } from "./freezeModel";
import { fromLocalInput } from "./gameFormat";
import type { GameDraft } from "./gameFormModel";
import { closestDistance, NEAR_DISTANCE, type DeckMatchInput } from "./gameLinkDeck";
import type { ReceivedInfo } from "./receivedDraft";
import type { RefreshRequest } from "./ReceivedRefreshSheet";
import { ReceivedVdbCheck } from "./ReceivedVdbCheck";
import { useDeckMatchData } from "./useDeckMatchData";

type MatchData = Pick<DeckMatchInput, "cardsByDeck" | "versions" | "index">;

/** Ce que le rapprochement dit de lui-même, tant que le joueur n'a pas changé de deck. */
function matchNote({ link, match }: ReceivedInfo, deckKey: DeckKey | null): string | null {
  if (link.deck === null) return "Le lien ne porte pas de liste lisible : elle n'est pas comparée.";
  if (!match.compared) return "La liste n'a pas pu être comparée : le catalogue n'est pas encore sur cet appareil.";
  if (match.by === "near" && deckKey === match.deck?.key) return "Liste proche : vérifiez le deck.";
  if (deckKey !== null) return null;
  return match.by === "ambiguous" ? "Plusieurs decks possibles : choisissez le vôtre." : "Deck non reconnu.";
}

/** « Alastor ×2 », ou « Alastor : 2 → 3 » (de la liste actuelle à la liste jouée). */
function changeText({ name, from, to }: VersionChange): string {
  if (from === 0) return `${name} : ${to} en plus`;
  if (to === 0) return `${name} : ${from} en moins`;
  return `${name} : ${from} → ${to}`;
}

/** Ce qui sera enregistré quand la liste jouée n'est pas la liste actuelle. */
function outcomeText(
  data: MatchData,
  deck: LocalDeck,
  played: Decklist,
  tournament: LocalTournament | undefined,
): string {
  if (tournament?.deckVersions.some((version) => version.deckKey === deck.key)) {
    return "Ce tournoi a déjà une liste pour ce deck : la liste reçue ne sera pas retenue.";
  }
  const same = data.versions
    .filter((version) => version.deckId === deck.id && sameDecklist(decklistOf(version.cards), played))
    .map((version) => version.number);
  return same.length > 0
    ? `La partie sera rattachée à la v${Math.max(...same)}, qui a cette liste.`
    : "La liste jouée sera enregistrée avec la partie ; la liste actuelle du deck ne change pas.";
}

/** Écarts, avertissement et relecture VDB pour le deck choisi. */
function DeckComparison({
  received,
  data,
  deck,
  tournament,
  onRefresh,
}: {
  received: ReceivedInfo;
  data: MatchData;
  deck: LocalDeck;
  tournament: LocalTournament | undefined;
  onRefresh: (request: RefreshRequest) => void;
}) {
  const { played } = received.match;
  if (!played) return null;
  const list = decklistOf(played);
  const current = decklistOf(data.cardsByDeck.get(deck.key) ?? []);
  const far = closestDistance(data, deck, list) > NEAR_DISTANCE;
  const rows = (cards: Decklist) => [...cards].map(([cardId, quantity]) => ({ cardId, quantity }));
  const changes = versionChanges(rows(current), played, (id) => data.index.byId.get(id)?.name ?? `Carte ${id}`);
  const lines = [...changes.entries, ...changes.exits, ...changes.changed];

  return (
    <>
      {far && (
        <p className="error-text" role="alert" data-testid="received-far">
          La liste jouée est très différente de ce deck : vérifiez que c'est le bon.
        </p>
      )}
      {lines.length === 0 ? (
        <p className="hint" data-testid="received-same">
          La liste jouée est la liste actuelle du deck.
        </p>
      ) : (
        <>
          <p className="hint">Écarts entre la liste actuelle et la liste jouée :</p>
          <ul className="received-game__changes" data-testid="received-changes">
            {lines.map((line) => (
              <li key={line.cardId}>{changeText(line)}</li>
            ))}
          </ul>
          <p className="hint" data-testid="received-outcome">
            {outcomeText(data, deck, list, tournament)}
          </p>
          <ReceivedVdbCheck deck={deck} played={played} index={data.index} onRefresh={onRefresh} />
        </>
      )}
    </>
  );
}

/** Une autre partie de la même minute, avec le même deck (P7, autre appareil). */
function hasTwin(games: LocalGame[], draft: GameDraft): boolean {
  const iso = fromLocalInput(draft.playedAt);
  if (iso === null || draft.deckKey === null) return false;
  const minute = Math.floor(Date.parse(iso) / 60000);
  return games.some(
    (game) => game.me.deckKey === draft.deckKey && Math.floor(Date.parse(game.playedAt) / 60000) === minute,
  );
}

/** L'encart en tête d'une partie reçue (Lot 20, P6, P11, P12). */
export function ReceivedGamePanel({
  received,
  draft,
  decks,
  games,
  tournament,
  onRefresh,
}: {
  received: ReceivedInfo;
  draft: GameDraft;
  decks: LocalDeck[];
  games: LocalGame[];
  tournament: LocalTournament | undefined;
  onRefresh: (request: RefreshRequest) => void;
}) {
  const data = useDeckMatchData();
  const deck = decks.find((item) => item.key === draft.deckKey);
  const note = matchNote(received, draft.deckKey);
  const unknown = received.match.unknownVeknIds.length;

  return (
    <div className="quote-block received-game" data-testid="received-game">
      <p>Partie reçue de Master of the Night</p>
      {note && <p data-testid="received-note">{note}</p>}
      {unknown > 0 && (
        <p className="error-text" role="alert" data-testid="received-unknown">
          {unknown === 1 ? "Une carte de la liste reçue est inconnue" : `${unknown} cartes de la liste reçue sont inconnues`}{" "}
          de ce catalogue : la partie sera enregistrée sur la liste actuelle du deck.
        </p>
      )}
      {received.match.played && draft.deckKey === null && (
        <p className="hint">Sans deck, la liste reçue n'est pas enregistrée.</p>
      )}
      {hasTwin(games, draft) && (
        <p className="error-text" role="alert" data-testid="received-twin">
          Une partie commence à la même minute avec ce deck : vérifiez avant d'enregistrer.
        </p>
      )}
      {data && deck && (
        <DeckComparison
          received={received}
          data={data}
          deck={deck}
          tournament={tournament}
          onRefresh={onRefresh}
        />
      )}
    </div>
  );
}
