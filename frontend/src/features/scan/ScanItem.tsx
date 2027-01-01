import { useState } from "react";
import { TrashIcon } from "@phosphor-icons/react";
import { useGuardedAction } from "../../components/useGuardedAction";
import { t } from "../../i18n";
import { cardLabel, cardSetLabelById } from "../../labels";
import { SCAN_RETENTION_MS, useVtesOffline, type CardRow, type InventoryKey, type ScanRow } from "../../offline/vtes";
import { useCardSetOptions } from "../stock/useCardSetOptions";
import { useLanguageOptions } from "../stock/useLanguageOptions";
import { ScanPhoto } from "./ScanPhoto";
import { daysLeft, doubtsOf, draftFor } from "./scanDraft";
import { useScanCards } from "./useScans";

/** A scanned card: its photo, what the device read, and the three possible answers. */
export function ScanItem({
  scan,
  inventory,
  onCorrect,
}: {
  scan: ScanRow;
  inventory: InventoryKey | undefined;
  onCorrect: () => void;
}) {
  const { actions } = useVtesOffline();
  const card = useScanCards(scan)?.at(0);
  const codes = useLanguageOptions().map((language) => language.code);
  const action = useGuardedAction();
  const [now] = useState(() => Date.now());

  const confirm = (known: CardRow) => {
    const { languageCode, cardSetId } = draftFor(known, scan, codes);
    // A card without a set in the catalogue: the correction sheet says so.
    if (cardSetId === null) return onCorrect();
    void action.run(() => actions.confirmScan(scan.id, { cardId: known.id, languageCode, cardSetId, inventory }));
  };

  return (
    <li className="scan-item" data-testid="scan-item" data-status={scan.status}>
      <ScanPhoto scan={scan} className="scan-item__photo" />
      <div className="scan-item__main">
        <Proposal scan={scan} card={card} codes={codes} />
        <p className="scan-item__meta">
          {t("scan.daysLeft", { count: daysLeft(scan.takenAt, SCAN_RETENTION_MS, now) })}
        </p>
        {scan.sentAt === null && (
          <p className="scan-item__meta" data-testid="scan-local">
            {t("scan.onlyHere")}
          </p>
        )}
        <div className="scan-item__actions">
          {card && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={action.pending}
              onClick={() => confirm(card)}
              data-testid="scan-confirm"
            >
              {t("scan.confirm")}
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={onCorrect} data-testid="scan-correct">
            {card ? t("scan.correct") : t("scan.chooseCard")}
          </button>
          <button
            type="button"
            className="btn-danger-text"
            aria-label={t("scan.delete")}
            disabled={action.pending}
            onClick={() => void action.run(() => actions.deleteScan(scan.id))}
            data-testid="scan-delete"
          >
            <TrashIcon size={18} aria-hidden="true" />
          </button>
        </div>
        {action.error && (
          <p className="error-text" role="alert">
            {action.error}
          </p>
        )}
      </div>
    </li>
  );
}

const DOUBTS = { set: "scan.checkSet", language: "scan.checkLanguage", both: "scan.checkBoth" } as const;

function Proposal({ scan, card, codes }: { scan: ScanRow; card: CardRow | undefined; codes: string[] }) {
  const cardSets = useCardSetOptions();
  if (scan.status === "queued") return <p className="scan-item__name">{t("scan.waiting")}</p>;
  if (!card) return <p className="scan-item__name">{t("scan.notRecognised")}</p>;
  const { languageCode, cardSetId } = draftFor(card, scan, codes);
  const doubt = doubtsOf(scan, card, codes);
  return (
    <>
      <p className="scan-item__name" data-testid="scan-name">
        {cardLabel(card)}
      </p>
      <p className="scan-item__meta" data-testid="scan-details">
        {languageCode}
        {cardSetId !== null && ` · ${cardSetLabelById(cardSetId, cardSets.byId)}`}
      </p>
      {doubt && (
        <p className="scan-item__doubt" data-testid="scan-doubt">
          {t(DOUBTS[doubt])}
        </p>
      )}
    </>
  );
}
