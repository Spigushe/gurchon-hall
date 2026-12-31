import { useEffect, useState } from "react";
import type { components } from "../../api-client/schema";
import { useApiClient } from "../../app/apiClientContext";
import { t } from "../../i18n/translate";

export type DeckVersionLegality = components["schemas"]["DeckVersionLegality"];

export type VersionLegalityOutcome =
  | { kind: "ready"; legality: DeckVersionLegality }
  | { kind: "error"; message: string };

interface Settled {
  key: string;
  outcome: VersionLegalityOutcome;
}

/**
 * Légalité d'une version jouée à une date (Lot 8, P11), lue **depuis le
 * serveur** (`GET /decks/{id}/versions/{numero}/legalite?on=`), comme toute
 * légalité : les règles VtES ne sont pas recodées côté client. La liste d'une
 * version ne change jamais, mais son numéro peut avancer (Lot 20, cas D) :
 * l'appelant remonte le lecteur quand l'identifiant de version change, et la
 * lecture se relance si le numéro ou la date changent.
 *
 * `null` hors ligne ou tant que la lecture est en cours.
 */
export function useVersionLegality(
  deckId: number,
  number: number,
  on: string,
  online: boolean,
): VersionLegalityOutcome | null {
  const client = useApiClient();
  const requestKey = `${deckId}|${number}|${on}`;
  const [settled, setSettled] = useState<Settled | null>(null);

  useEffect(() => {
    if (!online) return;
    let cancelled = false;
    const settle = (outcome: VersionLegalityOutcome) => {
      if (!cancelled) setSettled({ key: requestKey, outcome });
    };
    client
      .GET("/decks/{deck_id}/versions/{number}/legalite", {
        params: { path: { deck_id: deckId, number }, query: { on } },
      })
      .then((result) => {
        if (result.data) {
          settle({ kind: "ready", legality: result.data });
        } else {
          settle({ kind: "error", message: t("games.responseStatus", { status: result.response.status }) });
        }
      })
      .catch(() => settle({ kind: "error", message: t("games.serverUnreachable") }));
    return () => {
      cancelled = true;
    };
  }, [client, online, deckId, number, on, requestKey]);

  if (!online) return null;
  return settled?.key === requestKey ? settled.outcome : null;
}
