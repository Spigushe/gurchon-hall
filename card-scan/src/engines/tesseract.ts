import { createWorker } from "tesseract.js";
import type { ImageLike } from "tesseract.js";
import type { ImageInput, OcrEngine, OcrLine } from "../types.ts";

export interface TesseractEngineOptions {
  /**
   * Modèles de langue à charger, au format de Tesseract (`eng`, `fra`…).
   * Le titre anglais imprimé sous un titre traduit rend `eng` indispensable.
   */
  languages?: string[];
  /**
   * Où chercher les modèles (`langPath` de Tesseract.js). Dans la PWA, un
   * chemin servi par l'application, mis en cache à la première utilisation,
   * hors du precache ; omis, Tesseract.js les télécharge depuis son CDN.
   */
  langPath?: string;
}

function toImageLike(image: ImageInput): ImageLike {
  if (typeof image === "string" || image instanceof Blob) return image;
  // En Node, Tesseract.js attend un Buffer ; dans un navigateur, un Blob.
  return typeof Buffer === "undefined" ? new Blob([new Uint8Array(image)]) : Buffer.from(image);
}

/** Découpe le texte rendu en lignes non vides. */
export function splitLines(text: string): OcrLine[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => ({ text: line, confidence: null }));
}

/**
 * Adaptateur Tesseract.js. Le worker se crée une fois et sert à toute une
 * séance de scan ; `terminate` le libère.
 */
export async function createTesseractEngine(options: TesseractEngineOptions = {}): Promise<OcrEngine> {
  const worker = await createWorker(
    options.languages ?? ["eng", "fra"],
    undefined,
    options.langPath ? { langPath: options.langPath } : {},
  );
  return {
    async recognize(image) {
      const { data } = await worker.recognize(toImageLike(image));
      return splitLines(data.text);
    },
    async terminate() {
      await worker.terminate();
    },
  };
}
