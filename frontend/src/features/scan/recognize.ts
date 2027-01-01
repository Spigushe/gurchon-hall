import { cardImage, photoImage, scanCard, titleBands, toBmp, toGray } from "gurchon-card-scan";
import type { CardIndex, OcrEngine, SymbolTemplate } from "gurchon-card-scan";
import type { ReadResult } from "../../offline/vtes";
import { readingOf } from "./scanReading";

/** Short side of the copy kept on the device once the server has the photo: enough to check. */
const PREVIEW_SIDE = 900;

/** What a reading needs, prepared once. */
export interface Reader {
  engine: OcrEngine;
  index: CardIndex;
  templates: SymbolTemplate[];
}

function draw(bitmap: ImageBitmap, scale: number) {
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas unavailable.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

/**
 * Reads a photo: the card is located, flattened, read, then matched with the catalogue and the
 * set symbols. Returns the reading and a lighter photo. Runs in the worker.
 */
export async function recognize(photo: Blob, { engine, index, templates }: Reader): Promise<ReadResult> {
  const started = performance.now();
  const bitmap = await createImageBitmap(photo, { imageOrientation: "from-image" });
  try {
    const { canvas, context } = draw(bitmap, 1);
    const { width, height } = canvas;
    const image = { width, height, data: toGray(context.getImageData(0, 0, width, height).data) };
    const flat = cardImage(image);
    const options = flat
      ? { card: toBmp(flat), titles: () => titleBands(flat).map(toBmp), symbols: { card: flat, templates } }
      : {};
    const reading = readingOf(await scanCard(toBmp(photoImage(image)), engine, index, options));
    const ms = Math.round(performance.now() - started);
    const scale = PREVIEW_SIDE / Math.min(width, height);
    const preview =
      scale < 1 ? await draw(bitmap, scale).canvas.convertToBlob({ type: "image/jpeg", quality: 0.8 }) : null;
    return { reading, preview, ms };
  } finally {
    bitmap.close();
  }
}
