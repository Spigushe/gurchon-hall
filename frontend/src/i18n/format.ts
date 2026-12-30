import { intlTag } from "./translate";

/** Locale-aware formats: never pass a fixed tag to `Intl` elsewhere. */

export const formatDate = (date: Date, options: Intl.DateTimeFormatOptions): string =>
  date.toLocaleDateString(intlTag(), options);

export const formatNumber = (value: number, options?: Intl.NumberFormatOptions): string =>
  value.toLocaleString(intlTag(), options);

/** Alphabetical order of the active language. */
export const compareText = (a: string, b: string, options?: Intl.CollatorOptions): number =>
  a.localeCompare(b, intlTag(), options);

/** "a, b and c" / "a, b or c" */
export const formatList = (items: readonly string[], type: "conjunction" | "disjunction" = "conjunction"): string =>
  new Intl.ListFormat(intlTag(), { type }).format(items);
