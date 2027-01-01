import { useId } from "react";
import { Switch } from "../../components/Switch";
import { t } from "../../i18n";
import { useScanSharing } from "./useScanSharing";

/** Account screen: share, or not, part of the scans with the study of the reading. */
export function ScanSharingSection() {
  const id = useId();
  const { answer, choose, failed } = useScanSharing();
  return (
    <section className="account-section" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`} className="kicker">
        {t("scan.sharingTitle")}
      </h3>
      <Switch
        id={id}
        checked={answer === true}
        onChange={choose}
        label={t("scan.sharingSwitch")}
        hint={t("scan.sharingHint")}
        data-testid="account-scan-sharing"
      />
      {failed && (
        <p className="error-text" role="alert" data-testid="account-scan-sharing-error">
          {t("scan.sharingNotSaved")}
        </p>
      )}
    </section>
  );
}
