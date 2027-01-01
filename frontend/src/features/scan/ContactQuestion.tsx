import { useId, useRef } from "react";
import { Sheet, SheetHeader } from "../../components/Sheet";
import { t } from "../../i18n";

/**
 * Nothing of the reading was right: may the person be contacted? Asked photo by photo; closing the
 * question goes back to the correction, nothing sent.
 */
export function ContactQuestion({ onAnswer, onClose }: { onAnswer: (contact: boolean) => void; onClose: () => void }) {
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  return (
    <Sheet titleId={titleId} titleRef={titleRef} onClose={onClose} className="sheet--dialog" data-testid="scan-contact">
      <SheetHeader title={t("scan.contactTitle")} titleId={titleId} titleRef={titleRef} onClose={onClose} />
      <div className="scan-sharing">
        <p>{t("scan.contactWhy")}</p>
        <p>{t("scan.contactWhat")}</p>
      </div>
      <div className="app-update-dialog__actions">
        <button type="button" className="btn btn-primary" onClick={() => onAnswer(true)} data-testid="scan-contact-yes">
          {t("scan.contactYes")}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => onAnswer(false)} data-testid="scan-contact-no">
          {t("scan.contactNo")}
        </button>
      </div>
    </Sheet>
  );
}
