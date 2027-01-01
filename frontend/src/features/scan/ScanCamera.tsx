import { useEffect, useId, useRef, useState } from "react";
import { guideRect } from "gurchon-card-scan";
import { Sheet, SheetHeader } from "../../components/Sheet";
import { formatNumber, t } from "../../i18n";
import { createAim, type AimHint } from "./aim";
import type { ScanShot } from "../../offline/vtes";
import {
  closeCamera,
  createFrameGrabber,
  openCamera,
  setZoom,
  takePhoto,
  tuneCamera,
  type ZoomRange,
} from "./camera";

/** From one analysis to the next, computing included; never less than 30 ms of rest. */
const INTERVAL_MS = 90;

const HINTS: Record<AimHint, string> = {
  frame: t("scan.hintFrame"),
  motion: t("scan.hintMotion"),
  focus: t("scan.hintFocus"),
  hold: t("scan.hintHold"),
  next: t("scan.hintNext"),
};

interface Aiming {
  hint: AimHint;
  found: boolean;
  /** Size of the analysed image, which is that of the frame drawn. */
  width: number;
  height: number;
}

const START: Aiming = { hint: "frame", found: false, width: 0, height: 0 };

const same = (a: Aiming, b: Aiming) =>
  a.hint === b.hint && a.found === b.found && a.width === b.width && a.height === b.height;

/**
 * The burst: the camera stays open, each card still in the frame is photographed by itself.
 * The reading goes on meanwhile and never holds back the next card.
 */
export function ScanCamera({
  onPhoto,
  onClose,
}: {
  onPhoto: (photo: Blob, shot: ScanShot) => Promise<void>;
  onClose: () => void;
}) {
  const titleId = useId();
  const zoomId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const shootRef = useRef<(capture: "auto" | "shutter") => Promise<void>>(async () => {});
  const onPhotoRef = useRef(onPhoto);
  const zoomRef = useRef<number | undefined>(undefined);
  const [aiming, setAiming] = useState(START);
  const [flashes, setFlashes] = useState(0);
  const [shots, setShots] = useState(0);
  const [zoom, setZoomRange] = useState<ZoomRange | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onPhotoRef.current = onPhoto;
  }, [onPhoto]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let active = true;
    let timer = 0;
    const aim = createAim();

    const shoot = async (capture: "auto" | "shutter") => {
      if (!video.videoWidth) return;
      aim.taken();
      try {
        const taken = takePhoto(video);
        // The card can go as soon as its image is taken, before it is saved.
        setFlashes((count) => count + 1);
        navigator.vibrate?.(60);
        await onPhotoRef.current(await taken, { capture, zoom: zoomRef.current });
        if (active) setShots((count) => count + 1);
      } catch {
        if (active) setError(t("scan.photoNotKept"));
      }
    };
    shootRef.current = shoot;

    const grab = createFrameGrabber(video);
    const analyse = async () => {
      const started = performance.now();
      if (video.videoWidth) {
        const frame = await grab();
        if (!active) return;
        const { fire, hint, found } = aim.push(frame);
        const next = { hint, found, width: frame.width, height: frame.height };
        setAiming((current) => (same(current, next) ? current : next));
        // Not waited for: the next card is aimed at while this one is saved.
        if (fire) void shoot("auto");
      }
      if (active) timer = window.setTimeout(() => void analyse(), Math.max(30, INTERVAL_MS - (performance.now() - started)));
    };

    const start = async () => {
      const stream = await openCamera();
      // Closed while the permission was being asked.
      if (!active) return closeCamera(stream);
      streamRef.current = stream;
      video.srcObject = stream;
      await video.play().catch(() => {});
      const range = await tuneCamera(stream);
      if (!active) return;
      zoomRef.current = range?.value;
      setZoomRange(range);
      await analyse();
    };
    start().catch(() => {
      if (active) setError(t("scan.cameraFailed"));
    });

    return () => {
      active = false;
      window.clearTimeout(timer);
      if (streamRef.current) closeCamera(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  // The camera does not stay on when the application goes to the background.
  useEffect(() => {
    const onHide = () => {
      if (document.hidden) onClose();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [onClose]);

  const changeZoom = (value: number) => {
    zoomRef.current = value;
    setZoomRange((range) => range && { ...range, value });
    if (streamRef.current) void setZoom(streamRef.current, value);
  };

  return (
    <Sheet titleId={titleId} titleRef={titleRef} onClose={onClose} className="scan-camera" data-testid="scan-camera">
      <SheetHeader title={t("scan.burst")} titleId={titleId} titleRef={titleRef} onClose={onClose} />
      {error && (
        <p className="error-text" role="alert" data-testid="scan-camera-error">
          {error}
        </p>
      )}
      <p className="scan-camera__hint" role="status" data-testid="scan-camera-hint">
        {HINTS[aiming.hint]}
      </p>
      <div className="scan-camera__view">
        <video ref={videoRef} className="scan-camera__video" autoPlay muted playsInline />
        {aiming.width > 0 && (
          <svg className="scan-camera__guide" viewBox={`0 0 ${aiming.width} ${aiming.height}`} aria-hidden="true">
            <rect {...guideRect(aiming.width, aiming.height)} rx="8" data-found={aiming.found || undefined} />
          </svg>
        )}
        {/* A new key plays the flash again at each shot. */}
        {flashes > 0 && <span key={flashes} className="scan-camera__flash" aria-hidden="true" />}
      </div>
      {zoom && (
        <div className="field">
          <label htmlFor={zoomId}>{t("scan.zoom", { value: formatNumber(zoom.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })}</label>
          <input
            id={zoomId}
            type="range"
            min={zoom.min}
            max={zoom.max}
            step={zoom.step}
            value={zoom.value}
            onChange={(event) => changeZoom(Number(event.target.value))}
          />
        </div>
      )}
      <div className="scan-camera__actions">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => void shootRef.current("shutter")}
          data-testid="scan-camera-shoot"
        >
          {t("scan.shoot")}
        </button>
        <button type="button" className="btn btn-primary" onClick={onClose} data-testid="scan-camera-done">
          {shots === 0 ? t("scan.done") : t("scan.doneCount", { count: shots })}
        </button>
      </div>
    </Sheet>
  );
}
