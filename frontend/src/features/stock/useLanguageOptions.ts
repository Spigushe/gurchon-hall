import { useCallback, useMemo } from "react";
import { useLiveQuery } from "../../offline/react";
import { useVtesOffline } from "../../offline/vtes";
import { t } from "../../i18n";

export interface LanguageOption {
  code: string;
  label: string;
}

/** Langues semées par le serveur, tant que `GET /langues` n'a jamais répondu. */
const SEEDED: LanguageOption[] = [
  { code: "EN", label: t("stock.languageEN") },
  { code: "FR", label: t("stock.languageFR") },
  { code: "ES", label: t("stock.languageES") },
  { code: "XX", label: t("stock.languageXX") },
];

/** The server seeds these codes with French labels: they are named in the interface language. */
const SEEDED_LABELS = new Map(SEEDED.map((option) => [option.code, option.label]));

/**
 * Langues proposées à la saisie : le miroir local de `GET /langues`, sinon les
 * langues semées. Une langue absente de la liste ne peut pas naître hors ligne
 * (`POST /langues` n'a pas d'équivalent dans la file) : on ne propose donc que
 * des codes que le serveur connaît.
 */
export function useLanguageOptions(): LanguageOption[] {
  const { db } = useVtesOffline();
  const query = useCallback(() => db.languages.toArray(), [db]);
  const rows = useLiveQuery(query);
  return useMemo(() => {
    if (!rows || rows.length === 0) return SEEDED;
    return [...rows]
      .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code))
      .map(({ code, label }) => ({ code, label: SEEDED_LABELS.get(code) ?? label }));
  }, [rows]);
}
