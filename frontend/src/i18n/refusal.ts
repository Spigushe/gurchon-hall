import { formatDate, formatNumber } from "./format";
import { hasMessage, rawMessage, t } from "./translate";
import type { MessageKey } from "./types";

/**
 * Translation of a server refusal, at display time: the message of the key
 * `errors.<camelCase of the code>` when it exists, else the server's English one.
 */

type Params = Readonly<Record<string, string | number | boolean | null>>;

export interface Refusal {
  /** Stable code of a `/sync` refusal. */
  reason?: string | null;
  /** Stable code of an online error body. */
  code?: string | null;
  params?: Params | null;
  /** The reasons of a refusal that has several. */
  causes?: ReadonlyArray<Refusal> | null;
  message?: string | null;
}

/** `venue_name_taken` -> `errors.venueNameTaken` */
export const errorKey = (code: string): string =>
  `errors.${code.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase())}`;

export function isTranslatable({ reason, code, causes }: Refusal): boolean {
  if (causes?.length) return causes.some(isTranslatable);
  const id = reason ?? code;
  return !!id && hasMessage(errorKey(id));
}

const TIERS: Readonly<Record<string, MessageKey>> = {
  standard: "games.tierStandard",
  national_championship: "games.tierNational",
  grand_prix: "games.tierGrandPrix",
  continental_championship: "games.tierContinental",
};

/** Params that carry an API value: the label to show instead. */
const ENUMS: Readonly<Record<string, Readonly<Record<string, MessageKey>>>> = {
  tier: TIERS,
  event_tier: TIERS,
  format: { constructed: "games.formatConstructed", draft: "games.formatDraft", other: "games.formatOther" },
  kind: {
    deck: "errors.kindDeck",
    player: "errors.kindPlayer",
    venue: "errors.kindVenue",
    tournament: "errors.kindTournament",
    game: "errors.kindGame",
    inventory: "errors.kindInventory",
    loan: "errors.kindLoan",
  },
  scope: { selected: "errors.scopeSelected", deleted_decks: "errors.scopeDeletedDecks", all: "errors.scopeAll" },
};

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(T.*)?$/;

function formatParam(name: string, value: string | number | boolean): string | number {
  if (typeof value === "number") return name.endsWith("_id") ? value : formatNumber(value);
  const text = String(value);
  const label = ENUMS[name]?.[text];
  if (label) return t(label);
  const date = /_(on|at)$/.test(name) ? ISO_DATE.exec(text) : null;
  if (!date) return text;
  const [, year, month, day, time] = date;
  // A calendar day is read as such, without going through the time zone.
  const instant = time ? new Date(text) : new Date(Number(year), Number(month) - 1, Number(day));
  return formatDate(instant, { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** What stands for a value the server knows to be missing (`null`); `undefined` if nothing does. */
function missingParam(code: string, name: string, params: Params): string | undefined {
  if (name === "card_name") return t("errors.unknownCard", { card_id: String(params.card_id) });
  if (name === "card_set_abbrev") return t("errors.unknownSet", { card_set_id: String(params.card_set_id) });
  if (name !== "name") return undefined;
  return code === "opponent_score_not_tracked" ? t("games.unnamedPlayer") : t("offline.thisDeck");
}

/** The number that picks the plural form: `count`, else the only `…_count` param. */
function pluralCount(params: Params): unknown {
  if (params.count !== undefined) return params.count;
  const counts = Object.keys(params).filter((name) => name.endsWith("_count"));
  return counts.length === 1 ? params[counts[0]] : undefined;
}

export function translateRefusal(refusal: Refusal): string {
  if (refusal.causes?.length) return refusal.causes.map(translateRefusal).join("\n");
  const fallback = refusal.message ?? "";
  const id = refusal.reason ?? refusal.code;
  const key = id ? errorKey(id) : "";
  if (!hasMessage(key)) return fallback;
  const params = refusal.params ?? {};
  const valueOf = (name: string): string | undefined => {
    const value = params[name];
    if (value === null) return missingParam(id ?? "", name, params);
    return value === undefined ? undefined : String(formatParam(name, value));
  };
  const count = pluralCount(params);
  const text = rawMessage(key, count);
  // A sentence with a value the server did not give is worse than the English one.
  if ([...text.matchAll(/\{(\w+)\}/g)].some(([, name]) => valueOf(name) === undefined)) return fallback;
  return text.replace(/\{(\w+)\}/g, (_, name: string) => valueOf(name) ?? "");
}

/** A rejected queue entry: its `code` is the verdict family, never a message key. */
export const translateRejection = ({ reason, params, causes, message }: Refusal): string =>
  translateRefusal({ reason, params, causes, message });
