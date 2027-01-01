import { useId, useRef, useState } from "react";
import { Sheet, SheetHeader } from "../../components/Sheet";
import { t } from "../../i18n";
import { useAppUpdate } from "../../offline/react";
import { useTour } from "../tour/TourContext";
import { useScanSharing } from "./useScanSharing";
import "./scans.css";

/**
 * Says once per account, when the scan is first opened, that part of the scans joins the study set
 * (Lot 22). Sharing is the default, but nothing is shared before this message has been answered:
 * closed without an answer, it comes back the next time the scan is opened.
 */
export function ScanSharingNotice() {
  const { answer, choose, failed } = useScanSharing();
  const { activeKey } = useTour();
  const update = useAppUpdate().view.kind;
  const [closed, setClosed] = useState(false);
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  // One message at a time: a tutorial or a new version comes first.
  if (answer !== null || closed || activeKey !== null || update !== "hidden") return null;

  return (
    <Sheet
      titleId={titleId}
      titleRef={titleRef}
      onClose={() => setClosed(true)}
      className="sheet--dialog"
      data-testid="scan-sharing-notice"
    >
      <SheetHeader
        kicker={t("scan.sharingTitle")}
        title={t("scan.sharingNoticeTitle")}
        titleId={titleId}
        titleRef={titleRef}
        onClose={() => setClosed(true)}
      />
      <div className="scan-sharing">
        <p>{t("scan.sharingNotice")}</p>
        <p>{t("scan.sharingAnonymous")}</p>
        <p>{t("scan.sharingChange")}</p>
      </div>
      {failed && (
        <p className="error-text" role="alert">
          {t("scan.sharingNotSaved")}
        </p>
      )}
      <div className="app-update-dialog__actions">
        <button type="button" className="btn btn-primary" onClick={() => choose(true)} data-testid="scan-sharing-accept">
          {t("scan.sharingAccept")}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => choose(false)} data-testid="scan-sharing-refuse">
          {t("scan.sharingRefuse")}
        </button>
      </div>
    </Sheet>
  );
}
