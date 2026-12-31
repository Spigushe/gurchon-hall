import { ClockCountdownIcon } from "@phosphor-icons/react";
import { Link } from "../../app/Link";
import type { DeckKey } from "../../offline/vtes";
import { averageVp, dayLabel, formatAverage, groupMeta, versionLabel, type VersionGroup } from "./bilanModel";
import { t } from "../../i18n/translate";

/** « v2 · depuis le 10 octobre », son bilan et « Voir la liste ». */
export function VersionLine({ deckKey, version, now }: { deckKey: DeckKey; version: VersionGroup; now: Date }) {
  const label = versionLabel(version);
  return (
    <li className="bilan-version" data-testid="bilan-version" data-version={version.key}>
      <span className="bilan-version__head">
        {version.pending && <ClockCountdownIcon size={14} className="bilan-version__pending" aria-hidden="true" />}
        <span className="bilan-version__label">{label}</span>
        {version.number !== null && (
          <span className="bilan-version__since"> · {t("analysis.since", { date: dayLabel(version.since, now) })}</span>
        )}
        {version.number !== null && (
          <Link
            to={{ name: "deckVersion", key: deckKey, number: version.number }}
            className="bilan-version__link"
            data-testid="bilan-version-link"
          >
            {t("analysis.viewList")}
          </Link>
        )}
      </span>
      <span className="bilan-version__meta">
        {groupMeta(version.stats)} · {t("analysis.averagePerGame", { average: formatAverage(averageVp(version.stats)) })}
      </span>
    </li>
  );
}
