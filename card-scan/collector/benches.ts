/**
 * Les bancs de calibrage, tirés des étiquettes : une photo est prise et
 * étiquetée une fois, puis entre dans tous les bancs dont elle remplit la
 * règle. Fichier pur : ajouter ou changer un banc se fait ici.
 */

export interface BenchPrinting {
  setCode: string;
  company: string;
}

export interface BenchPhoto {
  id: string;
  /** Date d'envoi, ISO 8601. */
  uploadedAt: string;
  setCode: string | null;
  language: string | null;
  conditions: string[];
  /** Impressions de la carte d'après le catalogue. */
  printings: BenchPrinting[];
}

export interface Bench {
  name: string;
  label: string;
  description: string;
  /** Effectif visé. */
  target: number;
  /** Reçoit les photos dans l'ordre d'envoi et rend celles du banc, dans ce même ordre. */
  select(photos: BenchPhoto[]): BenchPhoto[];
}

const DEFAULT_TARGET = 30;

const inLanguage = (language: string) => (photo: BenchPhoto): boolean => photo.language === language;

/** Autant d'anglaises que de françaises, plus au plus autant d'autres langues. */
function balanced(photos: BenchPhoto[]): BenchPhoto[] {
  const english = photos.filter(inLanguage("en"));
  const french = photos.filter(inLanguage("fr"));
  const size = Math.min(english.length, french.length);
  const others = photos.filter((p) => p.language !== null && p.language !== "en" && p.language !== "fr");
  const chosen = new Set([...english.slice(0, size), ...french.slice(0, size), ...others.slice(0, size)]);
  return photos.filter((photo) => chosen.has(photo));
}

/** L'extension n'est à trouver que si la carte en a plusieurs. */
function extensionToFind(photo: BenchPhoto): boolean {
  return photo.setCode !== null && new Set(photo.printings.map((p) => p.setCode)).size >= 2;
}

/**
 * Impression d'un titulaire autre que Paradox d'après krcg (`company` de
 * `expansions.json` : Wizards of the Coast, les trois raisons sociales de
 * White Wolf, Paradox Interactive AB). Promo et POD n'en ont pas : leurs
 * photos ne sont pas comptées, faute de savoir.
 */
function oldPrint(photo: BenchPhoto): boolean {
  const company = photo.printings.find((p) => p.setCode === photo.setCode)?.company ?? "";
  return company !== "" && !company.startsWith("Paradox");
}

export const BENCHES: Bench[] = [
  {
    name: "all",
    label: "Toutes",
    description: "Toutes les photos.",
    target: DEFAULT_TARGET,
    select: (photos) => photos,
  },
  {
    name: "all-en",
    label: "Anglais",
    description: "Les cartes en anglais.",
    target: DEFAULT_TARGET,
    select: (photos) => photos.filter(inLanguage("en")),
  },
  {
    name: "all-fr",
    label: "Français",
    description: "Les cartes en français.",
    target: DEFAULT_TARGET,
    select: (photos) => photos.filter(inLanguage("fr")),
  },
  {
    name: "mixed",
    label: "Langues mélangées",
    description: "Autant d'anglaises que de françaises, plus au plus autant d'autres langues.",
    target: 60,
    select: balanced,
  },
  {
    name: "set-extract",
    label: "Extension",
    description: "Extension connue, sur une carte imprimée dans au moins deux extensions.",
    target: DEFAULT_TARGET,
    select: (photos) => photos.filter(extensionToFind),
  },
  {
    name: "old-prints",
    label: "Anciennes impressions",
    description: "Extension d'un titulaire autre que Paradox (White Wolf, Wizards of the Coast).",
    target: DEFAULT_TARGET,
    select: (photos) => photos.filter(oldPrint),
  },
  {
    name: "hard",
    label: "Difficiles",
    description: "Au moins une condition cochée.",
    target: DEFAULT_TARGET,
    select: (photos) => photos.filter((photo) => photo.conditions.length > 0),
  },
];

export function findBench(name: string): Bench | undefined {
  return BENCHES.find((bench) => bench.name === name);
}
