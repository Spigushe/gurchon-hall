// Hors du fil principal : localise la carte sur la photo et rend la photo
// redressée. Rien n'est recadré : la photo tourne en entier, sur fond noir.
import { isSureCard, straightenAngle, toGray, turnedSize } from "./detect.js";
import { locateCard } from "./locate-card.js";

/** Petit côté de l'image sur laquelle la carte se cherche. */
const LOCATE_SIDE = 360;
const QUALITY = 0.92;

function grayOf(bitmap) {
  const scale = LOCATE_SIDE / Math.min(bitmap.width, bitmap.height);
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const context = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
  context.drawImage(bitmap, 0, 0, width, height);
  return { width, height, data: toGray(context.getImageData(0, 0, width, height).data) };
}

async function turned(bitmap, angle) {
  const size = turnedSize(bitmap.width, bitmap.height, angle);
  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext("2d");
  context.fillRect(0, 0, size.width, size.height);
  context.translate(size.width / 2, size.height / 2);
  context.rotate((angle * Math.PI) / 180);
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  return canvas.convertToBlob({ type: "image/jpeg", quality: QUALITY });
}

async function straighten(blob) {
  const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  try {
    const box = locateCard(grayOf(bitmap));
    if (!isSureCard(box)) return { status: "not-found" };
    const angle = straightenAngle(box);
    return angle ? { status: "turned", blob: await turned(bitmap, angle), angle } : { status: "straight" };
  } finally {
    bitmap.close();
  }
}

self.addEventListener("message", async ({ data }) => {
  try {
    self.postMessage({ id: data.id, result: await straighten(data.blob) });
  } catch {
    // Au moindre échec, la photo partira telle qu'elle a été prise.
    self.postMessage({ id: data.id, result: { status: "failed" } });
  }
});
