import { Link } from "../../app/Link";
import type { LocalTournament } from "../../offline/vtes";
import { t } from "../../i18n/translate";

/**
 * Sélecteur « Parties | Tournois | Bilan » (P2 du Lot 7, P10 du Lot 8). Il change de **route** (`#/parties` ↔
 * `#/tournois`), pas un simple état : on peut rouvrir l'un ou l'autre par son adresse.
 * Segmenté pleine largeur au mobile, onglets soulignés avec compteurs au bureau : la
 * même balise, c'est la feuille de style qui tranche (`.play-switch`). Une pastille compte
 * les tournois en cours, ceux que la liste marque ainsi : sans classement saisi (Lot 20).
 */
export function PlaySwitcher({
  active,
  gameCount,
  tournaments,
}: {
  active: "games" | "tournaments" | "bilan";
  gameCount?: number;
  tournaments?: readonly Pick<LocalTournament, "myRanking">[];
}) {
  const ongoing = tournaments?.filter((tournament) => tournament.myRanking === null).length ?? 0;
  return (
    <nav aria-label={t("games.switcherAria")} className="play-switch" data-testid="play-switch">
      <Link
        to={{ name: "games" }}
        current={active === "games"}
        className="play-switch__item"
        data-testid="play-switch-games"
      >
        {t("games.gamesTitle")}
        {gameCount !== undefined && <span className="play-switch__count"> · {gameCount}</span>}
      </Link>
      <Link
        to={{ name: "tournaments" }}
        current={active === "tournaments"}
        className="play-switch__item"
        data-testid="play-switch-tournaments"
      >
        {t("games.tournamentsTitle")}
        {tournaments && <span className="play-switch__count"> · {tournaments.length}</span>}
        {ongoing > 0 && (
          <span className="play-switch__ongoing" data-testid="play-switch-ongoing">
            {ongoing}
            <span className="play-switch__ongoing-label"> {t("games.inProgressInline")}</span>
          </span>
        )}
      </Link>
      <Link
        to={{ name: "bilan" }}
        current={active === "bilan"}
        className="play-switch__item"
        data-testid="play-switch-bilan"
      >
        {t("games.statsTab")}
      </Link>
    </nav>
  );
}
