import { Link } from "../../app/Link";
import { useConnectivity } from "../../offline/react";
import { findByKey, type DeckKey, type LocalGame, type LocalTournament } from "../../offline/vtes";
import { frozenAtLabel, roundsPlayedLabel, versionLegalityTag } from "./tournamentDecksModel";
import { useVersionLegality } from "./useVersionLegality";
import { t } from "../../i18n/translate";

/**
 * Pastille « Légal le 24 octobre » (P11) : élément à part, qu'on retire sans
 * toucher au reste du bloc. Lue en ligne, à la date de début du tournoi.
 */
function VersionLegalityTag({ deckId, number, on }: { deckId: number; number: number; on: string }) {
  const online = useConnectivity();
  const outcome = useVersionLegality(deckId, number, on, online);
  const { kind, label, detail } = versionLegalityTag(on, online, outcome);
  return (
    <span
      className={`legality-tag legality-tag--${kind}`}
      data-testid="tournament-deck-legality"
      data-legal={kind === "unknown" ? undefined : kind === "legal"}
      title={detail ?? undefined}
    >
      {label}
    </span>
  );
}

/**
 * « Decks joués » du détail d'un tournoi (Lot 8, écran 6 ; 1b-54, d32) : la
 * version de chaque deck dans le tournoi (A9), la partie qui l'a figée, les
 * rondes jouées avec, la légalité de la liste à la date du tournoi (P11) et le
 * lien vers sa liste.
 */
export function TournamentDecks({
  tournament,
  games,
  deckName,
}: {
  tournament: LocalTournament;
  games: readonly LocalGame[];
  deckName: (key: DeckKey) => string | null;
}) {
  if (tournament.deckVersions.length === 0) return null;
  return (
    <section className="game-page__deck" data-testid="tournament-decks">
      <h3 className="game-page__heading">{tournament.deckVersions.length > 1 ? t("games.decksPlayed") : t("games.myDeck")}</h3>
      <ul className="play-decks">
        {tournament.deckVersions.map((entry) => {
          const played = games.filter((game) => game.me.deckKey === entry.deckKey);
          const sub = [frozenAtLabel(findByKey(games, entry.frozenByGameKey)), roundsPlayedLabel(played)]
            .filter(Boolean)
            .join(" · ");
          return (
            <li key={entry.deckKey} className="game-deck" data-testid="tournament-deck" data-deck-key={entry.deckKey}>
              <div className="game-deck__main">
                <p className="game-deck__name">
                  {/* i18n-ignore: version mark */}
                  {deckName(entry.deckKey) ?? t("games.deck")} · v{entry.deckVersionNumber}
                </p>
                {sub && (
                  <p className="facts__note" data-testid="tournament-deck-frozen">
                    {sub}
                  </p>
                )}
              </div>
              <VersionLegalityTag key={entry.deckVersionId} deckId={entry.deckId} number={entry.deckVersionNumber} on={tournament.startDate} />
              <Link
                to={{ name: "deckVersion", key: entry.deckKey, number: entry.deckVersionNumber }}
                className="btn btn-secondary"
                data-testid="tournament-deck-version-link"
              >
                {t("games.viewList")}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
