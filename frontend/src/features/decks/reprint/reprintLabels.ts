import { plural } from "../../../labels";

/** Libellés du changement d'impression d'une ligne de deck (Lot 18, v2.4), sans React. */

export const REPRINT_BUTTON_TEXT = "Impression";

/** Nom accessible du bouton de la ligne : « Changer l'impression de Pistol (FR) ». */
export const reprintButtonLabel = (who: string) => `Changer l'impression de ${who}`;

export const REPRINT_PART_LEGEND = "Ce qui change d'impression";

export const REPRINT_PART_LABELS = { proxy: "Les proxies", real: "Les possédés" } as const;

export const REPRINT_OWNED_LEGEND = "En collection";

export const REPRINT_OTHERS_LEGEND = "Autres impressions (en proxy)";

export const REPRINT_EXTENSION_LABEL = "Extension";

export const REPRINT_LANGUAGE_LABEL = "Langue";

export const REPRINT_EXTENSION_PLACEHOLDER = "Choisir une extension";

/** La langue à choisir, quand l'extension est celle de la ligne et qu'aucune impression n'est encore choisie. */
export const REPRINT_LANGUAGE_PLACEHOLDER = "Choisir une langue";

export const REPRINT_LOADING = "Lecture des impressions…";

export const REPRINT_COUNT_LABEL = "Nombre à changer";

export const REPRINT_SUBMIT = "Changer l'impression";

export const REPRINT_CANCEL = "Annuler";

export const REPRINT_SOURCES_LEGEND = "D'où viennent les exemplaires qui manquent";

/**
 * Rien à proposer : ni exemplaire libre ailleurs, ni autre impression (D16, 2026-12-13). Sur une ligne sans proxy,
 * l'explication ajoute que les proxies, eux, changent librement d'impression.
 */
export function emptyChoicesLabel(part: "proxy" | "real", lineHasProxies = true): string {
  if (part === "proxy") return "Cette carte n'a aucune autre impression à proposer.";
  const base =
    "Aucune autre impression de cette carte n'a d'exemplaire libre dans votre collection : les possédés ne changent que vers une impression que vous avez.";
  return lineHasProxies ? base : `${base} Les proxies, eux, changent librement d'impression.`;
}

/** « EN · KMW · 2 libres » : une impression de la collection (D13). */
export function ownedOptionLabel(languageCode: string, setLabel: string, free: number): string {
  return `${languageCode} · ${setLabel} · ${plural(free, "libre")}`;
}

/** Le nombre réglé dépassait ce que l'impression choisie a de libres (D11) : il est ramené. */
export function boundedNotice(count: number, printing: string): string {
  return `Ramené à ${count} : ${printing} n'a que ${plural(count, "exemplaire libre", "exemplaires libres")}.`;
}

/** Ce qui manque avant de pouvoir valider (D10). */
export function missingSourcesLabel(missing: number): string {
  return `Il manque ${plural(missing, "exemplaire", "exemplaires")} : choisissez les rangements d'où les prendre.`;
}

export const REPRINT_CHOOSE_PART = "Choisissez ce qui change : les proxies ou les possédés.";

export const REPRINT_CHOOSE_PRINTING = "Choisissez l'impression vers laquelle changer.";

/**
 * « Non rangé », d'où puise le deck (jusqu'au Lot 15, le rangement de tous les decks), n'en a pas assez :
 * combien il en couvre, combien viennent d'ailleurs. Nommé à l'écran depuis le 2026-12-13.
 */
export function transferHint(freeInDeck: number, need: number): string {
  return `« Non rangé » couvre ${plural(freeInDeck, "exemplaire", "exemplaires")} : ${need} à prendre dans d'autres rangements.`;
}

/** La phrase qui précède la validation : ce qui va se passer. */
export function recapLabel(
  part: "proxy" | "real",
  count: number,
  target: string,
  taken: ReadonlyArray<{ name: string; quantity: number }>,
): string {
  const what = part === "proxy" ? plural(count, "proxy", "proxies") : plural(count, "exemplaire possédé", "exemplaires possédés");
  const verb = count > 1 ? "passent" : "passe";
  const from = taken.length > 0 ? ` (${taken.map(({ name, quantity }) => `${quantity} de ${name}`).join(", ")} transférés dans « Non rangé »)` : "";
  return `${what} ${verb} en ${target}${from}.`;
}
