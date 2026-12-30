import { formatVp } from "./gameFormat";
import "./playModule.css";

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
        {victoryPoints !== null && <small> VP</small>}
      </span>
      {gameWin === true && (
        <>
          <span className="sr-only"> · </span>
          <span className="result-mark__win">Game Win</span>
        </>
      )}
    </span>
  );
}
