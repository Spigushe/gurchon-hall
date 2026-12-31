import { useEffect, useState } from "react";
import { PushPinIcon, TrashIcon } from "@phosphor-icons/react";
import { Kbd } from "../../components/Kbd";
import { RefusalMessage } from "../../components/RefusalMessage";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useIsDesktop } from "../../components/useIsDesktop";
import { useKeyboardShortcuts } from "../../components/useKeyboardShortcuts";
import {
  DECK_ARCHETYPE_LABELS,
  findByKey,
  useLocalClans,
  useLocalDecks,
  useLocalGames,
  useLocalPlayers,
  useLocalTournaments,
  useLocalVenues,
  useVtesOffline,
  type ClanOption,
  type LocalDeck,
  type LocalGame,
  type LocalPlayer,
  type LocalTableLine,
} from "../../offline/vtes";
import { isNearPosition, positionLabel, positionsOfSeat } from "../analysis/analysisModel";
import { FreezeDialog } from "./FreezeDialog";
import { decksOfGame, versionNote } from "./freezeModel";
import { GameForm } from "./GameForm";
import { GamePageView } from "./GamePageView";
import { opponentName } from "./gameFormat";
import { t } from "../../i18n/translate";

type Editing = null | "game" | "table" | "freeze";

export interface SeatRow {
  key: string;
  seat: number | null;
  name: string;
  sub: string | null;
  /** Clan principal du deck adverse, pour son glyphe. */
  clan: string | null;
  /** « proie », « grand prédateur »… par rapport à mon siège (P7, P8). */
  position: string | null;
  near: boolean;
  me: boolean;
  unnamed: boolean;
}

/** « v2 », ou rien tant que la liste n'est pas figée. */
function versionMark(number: number | null): string | null {
  return number === null ? null : `v${number}`;
}

/** Le deck adverse d'une ligne : « Ministry · Bleed · Ministry stealth bleed », ou `null` s'il n'est pas saisi. */
function opponentDeckText(line: LocalTableLine, clans: readonly ClanOption[] | undefined): { clan: string | null; text: string | null } {
  const clan =
    line.opponentClanId === null
      ? null
      : (clans?.find((item) => item.id === line.opponentClanId)?.name ?? (clans ? t("games.unknownClan") : null));
  const parts = [
    clan,
    line.opponentDeckArchetype ? DECK_ARCHETYPE_LABELS[line.opponentDeckArchetype] : null,
    line.opponentDeckName,
  ].filter((part): part is string => part !== null && part !== "");
  return { clan, text: parts.length === 0 ? null : parts.join(" · ") };
}

/**
 * Détail d'une partie (écran 16, d10 à droite). Utilisé par la page `#/parties/<clé>`
 * et par le panneau de droite de la liste au bureau (`dense`), avec la même mise en page
 * (`GamePageView`).
 *
 * Pas de menu overflow : « Modifier », « Modifier la table » (seulement si la table est
 * connue, une table inconnue ne se remplace pas d'un bloc) et « Supprimer » restent des
 * boutons explicites, comme dans le détail d'un deck. Raccourcis bureau `E`, `T`,
 * inactifs dans un champ (comportement par défaut de `useKeyboardShortcuts`) et pendant
 * qu'une feuille est ouverte.
 */
export function GameDetail({
  game,
  dense = false,
  shortcuts = true,
  onEditingChange,
  onDeleted,
}: {
  game: LocalGame;
  dense?: boolean;
  /** Faux quand une feuille de la page parente est ouverte : `E` et `T` n'agissent pas derrière elle. */
  shortcuts?: boolean;
  /** Dit à la page parente qu'une feuille de modification est ouverte (elle coupe alors `N`). */
  onEditingChange?: (editing: boolean) => void;
  onDeleted?: () => void;
}) {
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  const isDesktop = useIsDesktop();
  const decks = useLocalDecks({ state: "all" });
  const venues = useLocalVenues();
  const players = useLocalPlayers();
  const clans = useLocalClans();
  const tournaments = useLocalTournaments();
  const games = useLocalGames();
  const [editing, setEditing] = useState<Editing>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    onEditingChange?.(editing !== null);
    return () => onEditingChange?.(false);
  }, [editing, onEditingChange]);

  const canEditTable = game.table !== null;
  useKeyboardShortcuts(
    [
      { keys: ["e"], onTrigger: () => setEditing("game"), legend: t("games.shortcutEditGame") },
      ...(canEditTable ? [{ keys: ["t"], onTrigger: () => setEditing("table"), legend: t("games.shortcutEditTable") }] : []),
    ],
    { enabled: isDesktop && shortcuts && editing === null },
  );

  const deckName = (key: LocalGame["me"]["deckKey"]): string | null => {
    if (key === null) return null;
    return decks?.find((deck) => deck.key === key)?.name ?? (decks ? t("games.unknownDeckHere") : "…");
  };
  const venue = game.venueKey && venues ? findByKey(venues, game.venueKey) : undefined;
  const myDeckRow = game.me.deckKey === null ? undefined : decks?.find((deck) => deck.key === game.me.deckKey);

  const seats = seatRows(game, players, clans, deckName);
  // Pas de regel tant que la partie attend la synchronisation (1b-58), ni sans deck à la table.
  const canFreeze = !game.pending && decksOfGame(game).length > 0;

  const actionsBlock = (
    <GameActions
      pending={action.pending}
      isDesktop={isDesktop}
      canFreeze={canFreeze}
      confirming={confirming}
      onEdit={setEditing}
      onDelete={() => setConfirming(true)}
    />
  );

  const confirmation = confirming && (
    <div data-testid="game-delete-confirmation">
      <p className="error-text" role="alert">
        {t("games.deleteGameQuestion")}
      </p>
      <div className="confirm-row" role="group" aria-label={t("games.confirmDeletion")}>
        <button
          type="button"
          className="chip-action chip-action--accent"
          disabled={action.pending}
          data-testid="game-delete-confirm"
          onClick={() =>
            void action
              .run(() => actions.deleteGame(game.key))
              .then((done) => {
                if (done) {
                  setConfirming(false);
                  onDeleted?.();
                }
              })
          }
        >
          {t("games.confirmDeletion")}
        </button>
        <button
          type="button"
          className="chip-action chip-action--neutral"
          disabled={action.pending}
          data-testid="game-delete-keep"
          onClick={() => setConfirming(false)}
        >
          {t("games.keep")}
        </button>
      </div>
    </div>
  );
  const errorText = action.error && (
    <p className="error-text" role="alert">
      <RefusalMessage message={action.error} />
    </p>
  );
  const myDeck = (
    <MyDeckValue name={deckName(game.me.deckKey)} deck={myDeckRow} version={versionMark(game.me.deckVersionNumber)} />
  );
  const note = versionNote(game, tournaments ?? [], games ?? []);

  return (
    <div className="game-detail" data-testid="game-detail" data-game-key={game.key}>
      <GamePageView
        game={game}
        myDeck={myDeck}
        note={note}
        venueName={venue?.name}
        rows={seats}
        wide={isDesktop && !dense}
        disabled={action.pending}
        onEditTable={() => setEditing("table")}
        actions={
          <>
            {actionsBlock}
            {errorText}
            {confirmation}
          </>
        }
      />

      {(editing === "game" || editing === "table") && (
        <GameForm game={game} adversariesOpen={editing === "table"} onClose={() => setEditing(null)} />
      )}
      {editing === "freeze" && <FreezeDialog game={game} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** Une ligne par siège de la table, puis les joueurs sans siège (ou au-delà de la table). */
function seatRows(
  game: LocalGame,
  players: LocalPlayer[] | undefined,
  clans: ClanOption[] | undefined,
  deckName: (key: LocalGame["me"]["deckKey"]) => string | null,
): SeatRow[] {
  const table = game.table;
  const seats: SeatRow[] = [];
  if (!table) return seats;
  const lineName = (line: LocalTableLine) => (line.isMe ? t("games.me") : opponentName(players, line.playerKey));
  // Ma ligne : « Banu Princes · v2 » ; un prêt : « avec mon …, prêté » ; sinon le deck adverse saisi.
  const lineDeck = (line: LocalTableLine): { clan: string | null; text: string | null } => {
    const name = deckName(line.deckKey);
    if (name !== null) {
      const text = line.isMe
        ? [name, versionMark(line.deckVersionNumber)].filter(Boolean).join(" · ")
        : t("games.lentDeckLine", { deck: name });
      return { clan: null, text };
    }
    return line.isMe ? { clan: null, text: null } : opponentDeckText(line, clans);
  };
  const lineRow = (line: LocalTableLine, key: string, seat: number | null): SeatRow => {
    const deck = lineDeck(line);
    const positions = line.isMe ? [] : positionsOfSeat(game.me.seat, game.playerCount, seat);
    return {
      key,
      seat,
      name: lineName(line),
      sub: deck.text,
      clan: deck.clan,
      position: positionLabel(positions),
      near: isNearPosition(positions),
      me: line.isMe,
      unnamed: false,
    };
  };
  for (let seat = 1; seat <= game.playerCount; seat += 1) {
    const line = table.find((candidate) => candidate.seat === seat);
    seats.push(
      line
        ? lineRow(line, `seat-${seat}`, seat)
        : {
            key: `seat-${seat}`,
            seat,
            name: t("games.seatUnnamed"),
            sub: null,
            clan: null,
            position: null,
            near: false,
            me: false,
            unnamed: true,
          },
    );
  }
  table
    .filter((line) => line.seat === null || line.seat > game.playerCount)
    .forEach((line, index) => seats.push(lineRow(line, `extra-${index}`, null)));
  return seats;
}

/** « Banu Princes#1234 · v2 », le discriminant estompé (1b-50). */
function MyDeckValue({ name, deck, version }: { name: string | null; deck: LocalDeck | undefined; version: string | null }) {
  if (name === null) return <>—</>;
  return (
    <>
      {name}
      {deck?.discriminator && <span className="facts__discriminator">#{deck.discriminator}</span>}
      {version && <span data-testid="game-fact-version"> · {version}</span>}
    </>
  );
}

/** Modifier, figer sur la liste actuelle, supprimer. */
function GameActions({
  pending,
  isDesktop,
  canFreeze,
  confirming,
  onEdit,
  onDelete,
}: {
  pending: boolean;
  isDesktop: boolean;
  canFreeze: boolean;
  confirming: boolean;
  onEdit: (editing: Exclude<Editing, null>) => void;
  onDelete: () => void;
}) {
  return (
    <div className="confirm-row" role="group" aria-label={t("games.gameActions")}>
      <button
        type="button"
        className="btn btn-primary"
        disabled={pending}
        data-testid="game-edit"
        aria-keyshortcuts="e"
        onClick={() => onEdit("game")}
      >
        {t("games.edit")}
        {/* i18n-ignore: keyboard key */}
        {isDesktop && <Kbd>E</Kbd>}
      </button>
      {canFreeze && (
        <button
          type="button"
          className="btn btn-secondary btn--freeze"
          disabled={pending}
          data-testid="game-freeze"
          onClick={() => onEdit("freeze")}
        >
          <PushPinIcon size={16} aria-hidden="true" />
          {t("games.freezeToCurrent")}
        </button>
      )}
      {!confirming && (
        <button
          type="button"
          className="btn-danger-text"
          disabled={pending}
          data-testid="game-delete"
          onClick={onDelete}
        >
          <TrashIcon size={16} />
          {t("games.delete")}
        </button>
      )}
    </div>
  );
}

