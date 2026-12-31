import { useEffect, useState } from "react";
import type { components } from "../../api-client/schema";
import { useApiClient } from "../../app/apiClientContext";
import { translateRefusal } from "../../i18n/refusal";
import { t } from "../../i18n/translate";
import { describeErrorBody } from "../../offline/vtes/transport";

export type DeckLegality = components["schemas"]["DeckLegality"];

/** The reasons of a verdict, in the language of the interface; a server without details gives the English ones. */
export const legalityReasons = ({ issues, issue_details }: Pick<DeckLegality, "issues" | "issue_details">): string[] =>
  issue_details?.length ? issue_details.map(translateRefusal) : issues;

export type LegalityOutcome =
  | { kind: "ready"; legality: DeckLegality }
  | { kind: "error"; message: string };

interface Settled {
  key: string;
  outcome: LegalityOutcome;
}

/**
 * Verdict de légalité d'un deck, lu **depuis le serveur** (`GET
 * /decks/{id}/legalite`) : la légalité se calcule à la demande côté back, la
 * dupliquer ici violerait la règle de ne pas recoder les règles VtES.
 *
 * `null` tant que la lecture est en cours (ou non éligible). Éligible seulement
 * en ligne et pour un deck qui a un identifiant serveur. `version` est
 * l'empreinte du deck (`deckLegalityVersion`) : elle relance la lecture dès que
 * le deck a changé, y compris depuis un autre appareil ; `null` tant que ses
 * lignes ne sont pas lues. Aucun recalcul manuel (v1.2.2, A1).
 */
export function useDeckLegality(
  deckId: number | null,
  online: boolean,
  version: string | null,
): LegalityOutcome | null {
  const client = useApiClient();
  const eligible = online && deckId !== null && version !== null;
  const requestKey = `${deckId}|${version}`;
  const [settled, setSettled] = useState<Settled | null>(null);

  useEffect(() => {
    if (!eligible || deckId === null) return;
    let cancelled = false;
    const settle = (outcome: LegalityOutcome) => {
      if (!cancelled) setSettled({ key: requestKey, outcome });
    };
    client
      .GET("/decks/{deck_id}/legalite", { params: { path: { deck_id: deckId } } })
      .then((result) => {
        if (result.data) {
          settle({ kind: "ready", legality: result.data });
        } else {
          const detail =
            describeErrorBody(result.error) || t("decks.serverStatus", { status: result.response.status });
          settle({ kind: "error", message: detail });
        }
      })
      .catch(() => settle({ kind: "error", message: t("decks.serverUnreachable") }));
    return () => {
      cancelled = true;
    };
  }, [client, eligible, deckId, requestKey]);

  if (!eligible) return null;
  return settled?.key === requestKey ? settled.outcome : null;
}
