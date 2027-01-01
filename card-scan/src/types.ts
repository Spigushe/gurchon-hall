/**
 * Public types of card-scan.
 *
 * The library has its own catalogue format, independent of the application: for the study, it is
 * built from the krcg files (`bench/krcg.ts`); in the PWA, an adapter builds it from the Dexie
 * mirror. The core reads neither the network, nor Dexie, nor files.
 */

/** One printing of a card in a set. */
export interface ScanPrinting {
  /** krcg code of the set (`NB`, `V5`, `Promo`…). */
  setCode: string;
  setName: string;
  /** Copyright holder according to krcg (`Paradox Interactive AB`…), empty if unknown. */
  company: string;
  /**
   * Known dates of the printing, as YYYY-MM-DD: the release date of the set, and those of the dated
   * occurrences (promos, POD). May be empty.
   */
  dates: string[];
  /** A promo added on top of krcg: it does not come before a set. */
  promo?: boolean;
}

export type CardKind = "crypt" | "library";

/** A catalogue card, as recognition needs it. */
export interface ScanCard {
  /** VEKN identifier (`vekn_id` in the application). */
  id: number;
  /** Name printed in English. */
  name: string;
  kind: CardKind;
  /** Group of a vampire (`G6`), null for a library card. */
  group: string | null;
  advanced: boolean;
  /** Translated names by language code (`fr`, `es`…). */
  translatedNames: Record<string, string>;
  /** Printed text (rules and flavour) by language code, `en` included. */
  texts?: Record<string, string>;
  printings: ScanPrinting[];
}

/** A line of text returned by an OCR engine. */
export interface OcrLine {
  text: string;
  /** Confidence of the engine, from 0 to 100, or null if it gives none. */
  confidence: number | null;
}

/** What an OCR engine accepts: a path or URL, bytes, or a Blob (photo taken in the PWA). */
export type ImageInput = string | Uint8Array | Blob;

/** Contract of an OCR engine: Tesseract.js today, another one tomorrow. */
export interface OcrEngine {
  /** `line`: the image holds a single line, which most engines read better when told. */
  recognize(image: ImageInput, options?: { line?: boolean }): Promise<OcrLine[]>;
  terminate(): Promise<void>;
}

/** A proposed card, with the line that led to it. */
export interface CardCandidate {
  card: ScanCard;
  /** From 0 to 1: agreement of the text, confirmed by the title. Used for ranking. */
  score: number;
  /** OCR line of the recognised title, empty if the card comes from the text alone. */
  matchedLine: string;
  /** Catalogue name matched: the English name, or a translation. */
  matchedName: string;
  /** Language of the matched name: `en`, or the code of the translation. */
  matchedLanguage: string;
}

/** Copyright line read on the card. */
export interface CopyrightInfo {
  year: number;
  /** Holder recognised, as written in the catalogue, or null. */
  holder: string | null;
  line: string;
}

/** Why a printing is proposed. */
export type PrintingReason =
  | "only-printing"
  | "copyright-year"
  | "copyright-holder"
  | "fallback"
  /** The set symbol recognised on the card. */
  | "set-symbol";

export interface PrintingProposal {
  printing: ScanPrinting;
  reason: PrintingReason;
}

/** Result of a scan: proposals, never a decision. */
export interface ScanResult {
  lines: OcrLine[];
  /** The best cards, most likely first. */
  candidates: CardCandidate[];
  /** Printings proposed for the first card, most likely first. */
  printings: PrintingProposal[];
  copyright: CopyrightInfo | null;
  /** Language guessed from the text, or null. */
  languageHint: string | null;
  /** Time taken by the engine to read, in milliseconds. */
  ocrMs: number;
  /**
   * Time taken by the interpretation (matching, copyright, printings, language), in milliseconds:
   * this is what the matching prefilter brings down.
   */
  matchMs: number;
}
