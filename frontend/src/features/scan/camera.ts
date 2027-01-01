import { guideRect, sharpnessOf, toGray } from "gurchon-card-scan";
import type { AimFrame } from "./aim";

/** Long side of the image analysed by the aim. */
const ANALYSIS_SIDE = 320;
/** The piece read at full resolution to judge the sharpness, in video pixels. */
const DETAIL = { width: 480, height: 320 };
/** Its height in the frame: the card text, which tells more than the picture. */
const TEXT_AT = 0.72;
/** Short side of a photo kept: the reading gains nothing beyond. */
const PHOTO_SIDE = 1600;
/** Up close, the edges of the card are blurred and bent: zooming allows more distance. */
const DEFAULT_ZOOM = 2;
const MAX_ZOOM = 2.5;

type ZoomCapabilities = MediaTrackCapabilities & {
  zoom?: { min: number; max: number; step?: number };
  focusMode?: string[];
};

export interface ZoomRange {
  min: number;
  max: number;
  step: number;
  value: number;
}

export function openCamera(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2160 } },
  });
}

export function closeCamera(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

/** A refused setting leaves the camera as it is. */
async function adjust(stream: MediaStream, setting: object): Promise<void> {
  await stream
    .getVideoTracks()[0]
    ?.applyConstraints({ advanced: [setting] })
    .catch(() => {});
}

export const setZoom = (stream: MediaStream, zoom: number) => adjust(stream, { zoom });

/** Continuous focus, then the starting zoom; returns its range, null if the device has none. */
export async function tuneCamera(stream: MediaStream): Promise<ZoomRange | null> {
  const can = (stream.getVideoTracks()[0]?.getCapabilities?.() ?? {}) as ZoomCapabilities;
  if (can.focusMode?.includes("continuous")) await adjust(stream, { focusMode: "continuous" });
  if (!can.zoom) return null;
  const min = Math.max(can.zoom.min, 1);
  const max = Math.min(can.zoom.max, MAX_ZOOM);
  if (max <= min) return null;
  const value = Math.min(Math.max(DEFAULT_ZOOM, min), max);
  await setZoom(stream, value);
  return { min, max, step: can.zoom.step || 0.1, value };
}

/** `read`: kept in memory to read its pixels; otherwise it stays on the graphics card. */
function canvasOf(width: number, height: number, read: boolean): CanvasRenderingContext2D {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: read });
  if (!context) throw new Error("Canvas unavailable.");
  return context;
}

/** Reads the video for the aim, reusing its canvases from one image to the next. */
export function createFrameGrabber(video: HTMLVideoElement): () => Promise<AimFrame> {
  const detail = canvasOf(DETAIL.width, DETAIL.height, true);
  let small: CanvasRenderingContext2D | null = null;

  /** The card text, not shrunk: once shrunk, a slight blur no longer shows. */
  const sharpness = async (): Promise<number> => {
    const { width, height } = DETAIL;
    const rect = guideRect(video.videoWidth, video.videoHeight);
    const x = Math.max(0, Math.round(rect.x + (rect.width - width) / 2));
    const y = Math.max(0, Math.round(rect.y + rect.height * TEXT_AT - height / 2));
    // Cut out first, for the same reason as the shrinking below: never the whole 4K image.
    const part = await createImageBitmap(video, x, y, width, height).catch(() => null);
    if (part) detail.drawImage(part, 0, 0);
    else detail.drawImage(video, x, y, width, height, 0, 0, width, height);
    part?.close();
    return sharpnessOf(toGray(detail.getImageData(0, 0, width, height).data), width);
  };

  return async () => {
    const scale = ANALYSIS_SIDE / Math.max(video.videoWidth, video.videoHeight);
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    if (small?.canvas.width !== width || small.canvas.height !== height) small = canvasOf(width, height, true);
    // Shrunk before being read back: copying a 4K image to memory takes hundreds of
    // milliseconds on a phone. In “low”, aliasing passes for motion and the photo is never taken.
    const bitmap = await createImageBitmap(video, {
      resizeWidth: width,
      resizeHeight: height,
      resizeQuality: "medium",
    }).catch(() => null);
    small.drawImage(bitmap ?? video, 0, 0, width, height);
    bitmap?.close();
    const gray = toGray(small.getImageData(0, 0, width, height).data);
    return { gray, width, height, sharpness: await sharpness() };
  };
}

function drawPhoto(source: CanvasImageSource, width: number, height: number): Promise<Blob> {
  const scale = Math.min(1, PHOTO_SIDE / Math.min(width, height));
  const context = canvasOf(Math.round(width * scale), Math.round(height * scale), false);
  context.drawImage(source, 0, 0, context.canvas.width, context.canvas.height);
  return new Promise((resolve, reject) => {
    context.canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The photo could not be taken."))),
      "image/jpeg",
      0.9,
    );
  });
}

/** The image is the one shown at the call: only its encoding is waited for. */
export const takePhoto = (video: HTMLVideoElement) => drawPhoto(video, video.videoWidth, video.videoHeight);

/** An image chosen on the device, shrunk and without its metadata (location included). */
export async function importPhoto(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    return await drawPhoto(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}
