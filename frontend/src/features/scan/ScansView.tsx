import { useEffect, useId, useState, type ChangeEvent } from "react";
import { CameraIcon, ImagesIcon } from "@phosphor-icons/react";
import { LoadingState } from "../../components/Loading";
import { t } from "../../i18n";
import { addScan, useVtesOffline } from "../../offline/vtes";
import { useCatalog } from "../catalog/catalogContext";
import { CatalogPanel } from "../catalog/CatalogPanel";
import { HelpLink } from "../help/HelpLink";
import { InventoryField } from "../stock/InventoryField";
import { useInventoryChoice } from "../stock/useInventoryChoice";
import { BetaTag } from "./BetaTag";
import { importPhoto } from "./camera";
import { useCameraRefused } from "./cameraPermission";
import { ScanCamera } from "./ScanCamera";
import { ScanCorrection } from "./ScanCorrection";
import { ScanItem } from "./ScanItem";
import { ScanSharingNotice } from "./ScanSharingNotice";
import { useScanQueue, useScans, useScansDb } from "./useScans";
import "./scans.css";

/**
 * “Scans to review” (Lot 22, beta): cards are scanned in a burst, the device reads them, and each
 * waits here for an answer. Nothing enters the collection without it.
 */
export function ScansView() {
  const runtime = useVtesOffline();
  const scans = useScans();
  const db = useScansDb();
  const catalog = useCatalog();
  const destination = useInventoryChoice();
  const [scanning, setScanning] = useState(false);
  const camera = useCameraRefused();
  const [correctingId, setCorrectingId] = useState<string | null>(null);
  // Read again at each change: a photo opened before its reading then shows the proposed cards.
  const correcting = scans?.find((scan) => scan.id === correctingId);

  // The scans of the other devices, as of now.
  useEffect(() => void runtime.refresh(), [runtime]);

  return (
    <div className="scans-view" data-testid="scans-view">
      <div>
        <h2 className="page-title">
          {t("scan.title")} <BetaTag />
        </h2>
        <p className="page-meta">{t("scan.intro")}</p>
        <HelpLink topic="scan" testId="help-link-scans" />
      </div>

      {catalog.count === 0 && <CatalogPanel compact />}

      <div className="scans-view__actions">
        {!camera.refused && (
          <button type="button" className="btn btn-primary" onClick={() => setScanning(true)} data-testid="scan-start" data-tour="scan-burst">
            <CameraIcon size={18} aria-hidden="true" />
            {t("scan.burst")}
          </button>
        )}
        <ImportButton />
      </div>
      {camera.refused && (
        <p className="hint" role="status" data-testid="scan-camera-refused">
          {t("scan.burstNeedsCamera")}
        </p>
      )}

      <QueueStatus queued={(scans ?? []).filter((scan) => scan.status === "queued").length} />

      {scans === undefined && <LoadingState caption={t("scan.loading")} />}
      {scans?.length === 0 && (
        <p className="hint" data-testid="scans-empty">
          {t("scan.empty")}
        </p>
      )}
      {scans !== undefined && scans.length > 0 && (
        <>
          <div className="scans-destination">
            <InventoryField choice={destination} testId="scan-inventory" label={t("scan.destination")} />
          </div>
          <ul className="scans-list" data-testid="scans-list" data-tour="scan-list">
            {scans.map((scan) => (
              <ScanItem key={scan.id} scan={scan} inventory={destination.arg} onCorrect={() => setCorrectingId(scan.id)} />
            ))}
          </ul>
        </>
      )}

      {scanning && (
        <ScanCamera
          onPhoto={async (photo, shot) => {
            await addScan(db, photo, shot);
          }}
          onRefused={camera.onRefused}
          onClose={() => setScanning(false)}
        />
      )}
      {correcting && <ScanCorrection scan={correcting} destination={destination} onClose={() => setCorrectingId(null)} />}
      <ScanSharingNotice />
    </div>
  );
}

/** Photos already on the device, several at once. */
function ImportButton() {
  const id = useId();
  const db = useScansDb();
  const [failed, setFailed] = useState(0);

  const importFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    setFailed(0);
    for (const file of [...(input.files ?? [])]) {
      try {
        await addScan(db, await importPhoto(file));
      } catch {
        setFailed((count) => count + 1);
      }
    }
    // Emptied so that the same photos can be chosen again.
    input.value = "";
  };

  return (
    <>
      <label htmlFor={id} className="btn btn-secondary scans-view__import" data-tour="scan-photos">
        <ImagesIcon size={18} aria-hidden="true" />
        {t("scan.choosePhotos")}
        <input
          id={id}
          type="file"
          accept="image/*"
          multiple
          className="sr-only"
          onChange={(event) => void importFiles(event)}
          data-testid="scan-import"
        />
      </label>
      {failed > 0 && (
        <p className="error-text" role="alert">
          {t("scan.importFailed", { count: failed })}
        </p>
      )}
    </>
  );
}

function QueueStatus({ queued }: { queued: number }) {
  const { state, retry } = useScanQueue();
  if (queued === 0) return null;
  if (state === "unavailable") {
    return (
      <div className="notice-block" role="alert" data-testid="scan-queue-status" data-state={state}>
        <p className="notice-block__title">{t("scan.engineFailedTitle")}</p>
        <p>{t("scan.engineFailed")}</p>
        <button type="button" className="btn btn-secondary" onClick={retry}>
          {t("scan.retry")}
        </button>
      </div>
    );
  }
  return (
    <p className="hint" role="status" data-testid="scan-queue-status" data-state={state}>
      {state === "loading" ? t("scan.preparing") : t("scan.reading", { count: queued })}
    </p>
  );
}
