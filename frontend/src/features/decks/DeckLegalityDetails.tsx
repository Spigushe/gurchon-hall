import type { LocalDeck } from "../../offline/vtes";
import type { LegalityOutcome } from "./useDeckLegality";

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
 * et pas encore légales, alerte d'un deck actif devenu illégal
 * (`legality-active-illegal`), note brouillon, avertissement de version
 * (`legality-stale`), états indisponible (`legality-unavailable`) et erreur
 * (`legality-error`). Les effectifs sont dans le titre de l'infobulle.
 */
export function DeckLegalityDetails({
  deck,
  online,
  outcome,
}: {
  deck: LocalDeck;
  online: boolean;
  outcome: LegalityOutcome | null;
}) {
  let body = null;
  if (deck.id === null) {
    body = (
      <p className="hint" data-testid="legality-unavailable">
        Légalité disponible une fois le deck synchronisé.
      </p>
    );
  } else if (!online) {
    body = (
      <p className="hint" data-testid="legality-unavailable">
        Légalité indisponible hors ligne : elle sera consultable au retour du réseau.
        {deck.status === "active" &&
          " Un deck monté peut devenir illégal (bannissement, sortie de légalité) : vérifiez-le dès que vous êtes en ligne."}
      </p>
    );
  } else if (outcome?.kind === "error") {
    body = (
      <p className="error-text" role="alert" data-testid="legality-error">
        Verdict indisponible : {outcome.message}. Modifiez le deck pour relancer le calcul.
      </p>
    );
  } else if (outcome?.kind === "ready") {
    const legality = outcome.legality;
    body = (
      <>
        {deck.status === "active" && !legality.is_legal && (
          <p className="error-text" role="alert" data-testid="legality-active-illegal">
            Ce deck est monté mais n'est plus légal. Corrigez-le ou repassez-le en préparation.
          </p>
        )}
        {deck.status === "draft" && !legality.is_legal && (
          <p className="hint" data-testid="legality-draft-note">
            Un deck en préparation n'a pas à être légal : seul le passage à « monté » l'exige.
          </p>
        )}
        {legality.banned_cards.length > 0 && (
          <p className="hint" data-testid="legality-banned-names">
            Cartes bannies : {legality.banned_cards.map((card) => card.name).join(", ")}
          </p>
        )}
        {legality.not_yet_legal_cards.length > 0 && (
          <p className="hint" data-testid="legality-not-yet-legal-names">
            Pas encore légales : {legality.not_yet_legal_cards.map((card) => card.name).join(", ")}
          </p>
        )}
        {legality.issues.length > 0 && (
          <ul className="issues" data-testid="legality-issues">
            {legality.issues.map((issue) => (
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
          Des modifications de ce deck ne sont pas encore synchronisées : le verdict porte sur sa dernière version synchronisée.
        </p>
      )}
      {body}
    </div>
  );
}
