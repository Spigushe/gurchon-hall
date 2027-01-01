import { ScanIcon } from "@phosphor-icons/react";
import { Link } from "../../app/Link";
import { Kbd } from "../../components/Kbd";
import { t } from "../../i18n";
import { BetaTag } from "./BetaTag";
import { useScans } from "./useScans";
import "./scans.css";

/**
 * In the Collection, the way to the scan and to the cards waiting for an answer: a button of the
 * header on a desktop (shortcut `S`), a line under the title on a phone.
 */
export function ScansLink({ variant }: { variant: "button" | "line" }) {
  const count = useScans()?.length ?? 0;
  const button = variant === "button";
  return (
    <Link
      to={{ name: "stock", inventory: "scans" }}
      className={button ? "btn btn-secondary" : "scans-link"}
      aria-keyshortcuts={button ? "s" : undefined}
      data-testid="scans-link"
      data-tour="stock-scan"
    >
      <ScanIcon size={button ? 18 : 20} aria-hidden="true" />
      <span>{count > 0 ? t("scan.linkToReview", { count }) : t("scan.linkScan")}</span>
      <BetaTag />
      {/* i18n-ignore: keyboard key */}
      {button && <Kbd>S</Kbd>}
    </Link>
  );
}
