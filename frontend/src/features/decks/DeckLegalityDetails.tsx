import type { LocalDeck, LocalDeckCard } from "../../offline/vtes";
import { legalityReasons, type LegalityOutcome } from "./useDeckLegality";
import { t } from "../../i18n/translate";

/**
 * Pourquoi le deck a le statut que le serveur lui donne (Lot 17, P11) : « Complet »
 * s'il est légal et sans proxy, « En préparation » sinon. Le statut vient du
 * serveur (`deck.status`), le verdict et les lignes de l'écran en donnent la raison.
 */
function statusExplanation(deck: Pick<LocalDeck, "status">, isLegal: boolean, proxyCount: number): string {
  if (deck.status === "active") return t("decks.explainActive");
  if (proxyCount > 0) {
    return t(isLegal ? "decks.explainProxies" : "decks.explainIllegalProxies", { count: proxyCount });
  }
  return isLegal ? t("decks.explainOutdated") : t("decks.explainIllegal");
}

const proxyCountOf = (lines: readonly LocalDeckCard[] | undefined): number =>
  (lines ?? []).reduce((sum, line) => sum + line.proxyQuantity, 0);

/**
 * Détail du verdict de légalité (Lot 5c étape 1), dans l'infobulle (bureau)
 * ou sous la pastille (téléphone) de `DeckLegalityBadge`, aux deux largeurs
 * depuis la v1.2.2.
 *
 * Composant de présentation pur : il ne lit rien lui-même. Le verdict
 * (`outcome`) et l'état du réseau viennent de `DeckLegalityBadge`, qui est
 * le seul à appeler `useDeckLegality` sur l'écran — une seule lecture
 * serveur, relancée quand le deck change (`deckLegalityVersion`).
 *
 * Il montre, avec des `data-testid` : motifs en clair (`legality-issues`), noms des cartes bannies
 * et pas encore légales, explication du statut calculé (`deck-status-explain`),
 * avertissement de version
 * (`legality-stale`), états indisponible (`legality-unavailable`) et erreur
 * (`legality-error`). `lines` : les lignes du deck, d'où se compte le nombre de
 * proxies. Les effectifs sont dans le titre de l'infobulle.
 */
export function DeckLegalityDetails({
  deck,
  online,
  outcome,
  lines,
}: {
  deck: LocalDeck;
  online: boolean;
  outcome: LegalityOutcome | null;
  lines?: readonly LocalDeckCard[];
}) {
  let body = null;
  if (deck.id === null) {
    body = (
      <p className="hint" data-testid="legality-unavailable">
        {t("decks.legalityAfterSync")}
      </p>
    );
  } else if (!online) {
    body = (
      <p className="hint" data-testid="legality-unavailable">
        {t("decks.legalityOffline")}
      </p>
    );
  } else if (outcome?.kind === "error") {
    body = (
      <p className="error-text" role="alert" data-testid="legality-error">
        {t("decks.legalityError", { message: outcome.message })}
      </p>
    );
  } else if (outcome?.kind === "ready") {
    const legality = outcome.legality;
    body = (
      <>
        <p className="hint" data-testid="deck-status-explain">
          {statusExplanation(deck, legality.is_legal, proxyCountOf(lines))}
        </p>
        {legality.banned_cards.length > 0 && (
          <p className="hint" data-testid="legality-banned-names">
            {t("decks.bannedCards", { names: legality.banned_cards.map((card) => card.name).join(", ") })}
          </p>
        )}
        {legality.not_yet_legal_cards.length > 0 && (
          <p className="hint" data-testid="legality-not-yet-legal-names">
            {t("decks.notYetLegalCards", { names: legality.not_yet_legal_cards.map((card) => card.name).join(", ") })}
          </p>
        )}
        {legality.issues.length > 0 && (
          <ul className="issues" data-testid="legality-issues">
            {legalityReasons(legality).map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        )}
      </>
    );
  }

  return (
    <div className="deck-legality-details" data-testid="legality-details">
      {deck.pending && deck.id !== null && online && (
        <p className="hint" data-testid="legality-stale">
          {t("decks.legalityStale")}
        </p>
      )}
      {body}
    </div>
  );
}
