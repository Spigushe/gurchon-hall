import { isSureCard, locateCard, straightenAngle, toGray, turnedSize } from "gurchon-card-scan";

/** What became of a photo; `angle` in degrees, clockwise. */
export type Straightened =
  | { status: "turned"; photo: Blob; angle: number }
  | { status: "straight" | "notFound" | "failed" };

/** Short side of the image on which the card is looked for. */
const LOCATE_SIDE = 360;
const QUALITY = 0.92;

function canvasOf(width: number, height: number): [OffscreenCanvas, OffscreenCanvasRenderingContext2D] {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas unavailable.");
  return [canvas, context];
}

function grayOf(bitmap: ImageBitmap) {
  const scale = LOCATE_SIDE / Math.min(bitmap.width, bitmap.height);
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const [, context] = canvasOf(width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  return { width, height, data: toGray(context.getImageData(0, 0, width, height).data) };
}

/** The whole photo turned, on a black background: nothing is cropped. */
function turn(bitmap: ImageBitmap, angle: number): Promise<Blob> {
  const { width, height } = turnedSize(bitmap.width, bitmap.height, angle);
  const [canvas, context] = canvasOf(width, height);
  context.fillRect(0, 0, width, height);
  context.translate(width / 2, height / 2);
  context.rotate((angle * Math.PI) / 180);
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  return canvas.convertToBlob({ type: "image/jpeg", quality: QUALITY });
}

/** Sets the card of a photo upright. Any failure leaves the photo as it was taken. */
export async function straightenPhoto(photo: Blob): Promise<Straightened> {
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(photo, { imageOrientation: "from-image" });
    const box = locateCard(grayOf(bitmap));
    if (!isSureCard(box)) return { status: "notFound" };
    const angle = straightenAngle(box);
    return angle === 0 ? { status: "straight" } : { status: "turned", photo: await turn(bitmap, angle), angle };
  } catch {
    return { status: "failed" };
  } finally {
    bitmap?.close();
  }
}
