import { formatVp } from "./gameFormat";
import "./playModule.css";
import { t } from "../../i18n/translate";

/** Le résultat d'une partie dans une liste du module : les VP, puis l'étiquette « Game Win ». */
export function ResultMark({
  victoryPoints,
  gameWin,
  "data-testid": testId,
}: {
  victoryPoints: number | null;
  gameWin: boolean | null;
  "data-testid"?: string;
}) {
  return (
    <span className="result-mark" data-testid={testId}>
      <span className="result-mark__value">
        {victoryPoints === null ? "—" : formatVp(victoryPoints)}
        {victoryPoints !== null && <small> {t("games.vp")}</small>}
      </span>
      {gameWin === true && (
        <>
          <span className="sr-only"> · </span>
          <span className="result-mark__win">{t("games.gameWin")}</span>
        </>
      )}
    </span>
  );
}
