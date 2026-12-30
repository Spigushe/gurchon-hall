/**
 * Lecture de la page des promos de Black Chantry, qui complète krcg : une ligne
 * par promo, « Nom (précision) (précision) AAAA-MM-JJ ». Pure.
 */
import { createHash } from "node:crypto";
import type { ScanCard, ScanPrinting } from "../src/types.ts";
import type { KrcgCard } from "./krcg.ts";

export interface Promo {
  cardId: number;
  name: string;
  /** Les précisions entre parenthèses, telles que la page les écrit. */
  details: string[];
  /** La date que la page met en fin de ligne ; elle ne dit pas ce qu'elle date. */
  listed: string;
}

export interface PromoPage {
  promos: Promo[];
  /** Lignes datées dont la carte n'est pas identifiée avec certitude. */
  unmatched: string[];
}

export type PromoCard = Pick<KrcgCard, "id" | "printed_name" | "advanced"> & { name_variants?: { name: string }[] | null };

const ENTITIES: Record<string, string> = { amp: "&", quot: '"', apos: "'", nbsp: " ", lt: "<", gt: ">" };

function decode(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, entity: string) => {
    if (entity[0] !== "#") return ENTITIES[entity.toLowerCase()] ?? whole;
    const code = entity[1] === "x" || entity[1] === "X" ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return String.fromCodePoint(code);
  });
}

/** Les lignes des paragraphes, sans balises. */
function paragraphLines(page: string): string[] {
  return [...page.matchAll(/<p\b[^>]*>(.*?)<\/p>/gs)]
    .flatMap((paragraph) => paragraph[1]!.split(/<br\s*\/?>/i))
    .map((line) => decode(line.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim());
}

/** Nom replié pour la comparaison ; « Barrens, The » vaut « The Barrens ». */
function key(name: string): string {
  return name
    .replace(/^(.*), (The|An|A)$/i, "$2 $1")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function cardsByName(cards: PromoCard[]): Map<string, PromoCard[]> {
  const byName = new Map<string, PromoCard[]>();
  for (const card of cards) {
    for (const name of new Set([card.printed_name, ...(card.name_variants ?? []).map((variant) => variant.name)].map(key))) {
      byName.set(name, [...(byName.get(name) ?? []), card]);
    }
  }
  return byName;
}

export function parsePromos(page: string, cards: PromoCard[]): PromoPage {
  const byName = cardsByName(cards);
  const promos: Promo[] = [];
  const unmatched: string[] = [];
  for (const line of paragraphLines(page)) {
    const dated = /^(.+?) (\d{4}-\d{2}-\d{2})$/.exec(line);
    if (!dated) continue;
    const [, text, listed] = dated as unknown as [string, string, string];
    const advanced = /\badvanced\b/i.test(text);
    const name = text.split("(")[0]!.replace(/\badvanced\b/i, "").trim();
    // Un même nom sur plusieurs cartes (groupes différents) : la page ne tranche pas.
    const found = (byName.get(key(name)) ?? []).filter((card) => Boolean(card.advanced) === advanced);
    if (found.length !== 1) {
      unmatched.push(line);
      continue;
    }
    const details = [...text.matchAll(/\(([^()]*)\)/g)].map((match) => match[1]!.trim());
    promos.push({ cardId: found[0]!.id, name: found[0]!.printed_name, details, listed });
  }
  return { promos, unmatched };
}

/**
 * Le code d'une promo, stable d'une lecture à l'autre : il est écrit dans les
 * étiquettes du jeu d'étude, qui n'admettent que douze lettres et chiffres.
 */
export function promoCode({ cardId, details, listed }: Promo): string {
  return `BC${createHash("sha256").update(JSON.stringify([cardId, details, listed])).digest("hex").slice(0, 8)}`;
}

/** L'année que la promo annonce (« April 2025 Promo »), sinon la date de la page. */
function promoDate({ details, listed }: Promo): string {
  const year = /\b(?:19|20)\d{2}\b/.exec(details.join(" "))?.[0];
  return year && !listed.startsWith(year) ? `${year}-01-01` : listed;
}

/** Vrai si krcg porte déjà cette promo : un Promo Pack, ou une promo de la même année. */
function known(printings: ScanPrinting[], promo: Promo): boolean {
  const year = promoDate(promo).slice(0, 4);
  const pack = promo.details.some((detail) => /promo pack/i.test(detail));
  return printings.some(
    ({ setCode, dates }) =>
      (pack && setCode.startsWith("PP")) || (setCode === "Promo" && dates.some((date) => date.startsWith(year))),
  );
}

/** Le catalogue, les promos que krcg ignore ajoutées aux impressions de leur carte. Pure. */
export function withPromos(catalog: ScanCard[], promos: Promo[]): ScanCard[] {
  const byCard = new Map<number, Promo[]>();
  for (const promo of promos) byCard.set(promo.cardId, [...(byCard.get(promo.cardId) ?? []), promo]);
  return catalog.map((card) => {
    const added = (byCard.get(card.id) ?? [])
      .filter((promo) => !known(card.printings, promo))
      .map((promo) => ({
        setCode: promoCode(promo),
        setName: `Promo: ${promo.details.join(", ") || promo.listed}`,
        company: "",
        dates: [promoDate(promo)],
        promo: true,
      }));
    return added.length ? { ...card, printings: [...card.printings, ...added] } : card;
  });
}
