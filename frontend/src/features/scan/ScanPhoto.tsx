import { useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "../../api-client/client";
import { t } from "../../i18n";
import type { ScanRow } from "../../offline/vtes";

/** The photo of a scan: the one of this device, else the server's, which needs the network. */
export function ScanPhoto({ scan, className }: { scan: Pick<ScanRow, "id" | "photo">; className: string }) {
  const { id, photo } = scan;
  const ref = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);
  // The address is set outside the render: it is released with the image, without more state.
  useEffect(() => {
    if (!photo || !ref.current) return;
    const url = URL.createObjectURL(photo);
    ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  if (failed) return <span className={`${className} scan-photo--gone`}>{t("scan.photoUnavailable")}</span>;
  return (
    <img
      ref={ref}
      className={className}
      alt={t("scan.photoAlt")}
      loading="lazy"
      src={photo ? undefined : `${API_BASE_URL}/scans/${id}/image`}
      onError={() => setFailed(true)}
      data-testid="scan-photo"
    />
  );
}
