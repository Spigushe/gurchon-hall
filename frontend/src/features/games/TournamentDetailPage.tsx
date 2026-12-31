import { Link } from "../../app/Link";
import { navigate } from "../../app/routes";
import { LoadingState } from "../../components/Loading";
import { BackRow } from "../../components/Sheet";
import { useLocalTournament, type ResourceKey } from "../../offline/vtes";
import { TournamentDetail } from "./TournamentDetail";
import { t } from "../../i18n/translate";

/** Détail d'un tournoi, adressé par sa clé stable (`ref:<uuid>` ou `id:<n>`). */
export function TournamentDetailPage({ tournamentKey }: { tournamentKey: ResourceKey }) {
  // `undefined` : pas encore lu ; `null` : introuvable.
  const tournament = useLocalTournament(tournamentKey);

  if (tournament === undefined) {
    return (
      <div className="page" data-testid="tournament-loading">
        <LoadingState caption={t("games.readingTournament")} />
      </div>
    );
  }
  if (tournament === null) {
    return (
      <div className="page" data-testid="tournament-not-found">
        <h2 className="not-found__title">{t("games.tournamentNotFound")}</h2>
        <p className="not-found__body">{t("games.maybeDeletedTournament")}</p>
        <p>
          <Link to={{ name: "tournaments" }} className="btn-ghost">
            {t("games.backToTournaments")}
          </Link>
        </p>
      </div>
    );
  }
  return (
    <div className="page" data-testid="tournament-page">
      <BackRow label={t("games.tournamentsTitle")} onClick={() => navigate({ name: "tournaments" })} data-testid="tournament-back" />
      <TournamentDetail tournament={tournament} onDeleted={() => navigate({ name: "tournaments" })} />
    </div>
  );
}
