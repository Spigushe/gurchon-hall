import { useCallback, useState } from "react";
import { useLiveQuery } from "../../offline/react";
import { DEFAULT_CARD_LANGUAGE, readCardLanguage, useVtesOffline } from "../../offline/vtes";

/** Default card language of the account (Account page), English until it is chosen or read. */
export function useDefaultCardLanguage(): string {
  const { db } = useVtesOffline();
  const query = useCallback(() => readCardLanguage(db), [db]);
  return useLiveQuery(query) ?? DEFAULT_CARD_LANGUAGE;
}

/** Card language of an entry form: the account's default until the user picks one. */
export function useCardLanguageChoice(): [string, (code: string) => void] {
  const fallback = useDefaultCardLanguage();
  const [picked, setPicked] = useState<string | null>(null);
  return [picked ?? fallback, setPicked];
}
