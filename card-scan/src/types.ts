/**
 * Types publics de card-scan.
 *
 * La librairie a son propre format de catalogue, indépendant de l'application :
 * en étude, il se construit depuis les fichiers de krcg
 * (`bench/catalog-from-krcg.ts`) ; dans la PWA, un adaptateur le construira
 * depuis le miroir Dexie. Le cœur ne lit ni réseau, ni Dexie, ni fichier.
 */

/** Une impression d'une carte dans une extension. */
export interface ScanPrinting {
  /** Code krcg de l'extension (`NB`, `V5`, `Promo`…). */
  setCode: string;
  setName: string;
  /** Titulaire des droits d'après krcg (`Paradox Interactive AB`…), vide si inconnu. */
  company: string;
  /**
   * Dates connues de l'impression, au format AAAA-MM-JJ : la date de sortie de
   * l'extension, et celles des occurrences datées (promos, POD). Peut être vide.
   */
  dates: string[];
  /** Une promo ajoutée en complément de krcg : elle ne passe pas devant une extension. */
  promo?: boolean;
}

export type CardKind = "crypt" | "library";

/** Une carte du catalogue, telle que la reconnaissance en a besoin. */
export interface ScanCard {
  /** Identifiant VEKN (`vekn_id` dans l'application). */
  id: number;
  /** Nom imprimé en anglais. */
  name: string;
  kind: CardKind;
  /** Groupe d'un vampire (`G6`), nul en bibliothèque. */
  group: string | null;
  advanced: boolean;
  /** Noms traduits par code de langue (`fr`, `es`…). */
  translatedNames: Record<string, string>;
  /** Texte imprimé (règle et ambiance) par code de langue, `en` compris. */
  texts?: Record<string, string>;
  printings: ScanPrinting[];
}

/** Une ligne de texte rendue par un moteur d'OCR. */
export interface OcrLine {
  text: string;
  /** Confiance du moteur, de 0 à 100, ou nulle s'il n'en donne pas. */
  confidence: number | null;
}

/** Ce qu'un moteur d'OCR accepte : chemin ou URL, octets, ou Blob (photo prise dans la PWA). */
export type ImageInput = string | Uint8Array | Blob;

/** Contrat d'un moteur d'OCR : Tesseract.js aujourd'hui, un autre demain. */
export interface OcrEngine {
  recognize(image: ImageInput): Promise<OcrLine[]>;
  terminate(): Promise<void>;
}

/** Une carte proposée, avec la ligne qui l'a fait trouver. */
export interface CardCandidate {
  card: ScanCard;
  /** De 0 à 1 : accord du texte, confirmé par le titre. Sert à classer. */
  score: number;
  /** Ligne d'OCR du titre reconnu, vide si la carte vient du texte seul. */
  matchedLine: string;
  /** Nom du catalogue rapproché : le nom anglais, ou une traduction. */
  matchedName: string;
  /** Langue du nom rapproché : `en`, ou le code de la traduction. */
  matchedLanguage: string;
}

/** Ligne de copyright lue sur la carte. */
export interface CopyrightInfo {
  year: number;
  /** Titulaire reconnu, tel qu'écrit dans le catalogue, ou nul. */
  holder: string | null;
  line: string;
}

/** Pourquoi une impression est proposée. */
export type PrintingReason =
  | "only-printing"
  | "copyright-year"
  | "copyright-holder"
  | "fallback"
  /** Le symbole d'extension reconnu sur la carte. */
  | "set-symbol";

export interface PrintingProposal {
  printing: ScanPrinting;
  reason: PrintingReason;
}

/** Résultat d'un scan : des propositions, jamais une décision. */
export interface ScanResult {
  lines: OcrLine[];
  /** Les meilleures cartes, la plus probable en tête. */
  candidates: CardCandidate[];
  /** Impressions proposées pour la première carte, la plus probable en tête. */
  printings: PrintingProposal[];
  copyright: CopyrightInfo | null;
  /** Langue devinée du texte, ou nulle. */
  languageHint: string | null;
  /** Durée de la lecture par le moteur, en millisecondes. */
  ocrMs: number;
  /**
   * Durée de l'interprétation (rapprochement, copyright, impressions, langue),
   * en millisecondes : c'est elle que le préfiltre du rapprochement fait baisser.
   */
  matchMs: number;
}
