import { useState } from "react";
import { useConnectivity } from "../../offline/react";
import { ReconnectSheet } from "../auth/ReconnectSheet";
import { useCatalog } from "./catalogContext";
import { t } from "../../i18n";

/**
 * Où en est le catalogue, et le moyen de le mettre à jour.
 *
 * En forme compacte (pied de l'Atelier, handoff Nocturne) : une ligne de texte
 * 12px avec un lien de mise à jour, gardé sous forme compacte plutôt que
 * retiré (CLAUDE.md/plan du Lot 5 : retirer l'action serait un changement de
 * comportement). En forme pleine (Collection, catalogue absent) : bloc
 * complet avec le même contenu, plus visible.
 */
export function CatalogPanel({ compact = false }: { compact?: boolean }) {
  const { count, status, error, authRequired, update } = useCatalog();
  const online = useConnectivity();
  const missing = count === 0;
  const loading = status === "loading";
  const [reconnecting, setReconnecting] = useState(false);

  // Lot 6 : un 401 pendant le rafraîchissement n'est pas une panne à afficher
  // en rouge (`status` reste `"idle"`, `CatalogProvider`) — une invite à se
  // reconnecter, avec le même formulaire que le bandeau global.
  const authHint = authRequired && (
    <p className="hint" data-testid="catalog-auth-required">
      {t("catalog.authRequired")}{" "}
      <button type="button" className="btn-text" onClick={() => setReconnecting(true)} data-testid="catalog-reconnect">
        {t("catalog.signIn")}
      </button>
      {reconnecting && <ReconnectSheet onClose={() => setReconnecting(false)} />}
    </p>
  );

  const stateText =
    count === undefined
      ? t("catalog.reading")
      : missing
        ? t("catalog.notDownloaded")
        : t("catalog.upToDate", { count });

  if (compact) {
    return (
      <div data-testid="catalog-panel">
        <p className="row__meta" data-testid="catalog-state" data-count={count ?? ""}>
          {stateText}
          {!missing && count !== undefined && (
            <>
              {" · "}
              <button
                type="button"
                className="btn-text"
                onClick={() => void update()}
                disabled={!online || loading}
                data-testid="catalog-update"
              >
                {loading ? t("catalog.downloading") : t("catalog.update")}
              </button>
            </>
          )}
        </p>
        {missing && (
          <p className="row__meta">
            {!online && (
              <span data-testid="catalog-offline-hint">
                {t("catalog.offlineFirst")}{" "}
              </span>
            )}
            <button
              type="button"
              className="btn-text"
              onClick={() => void update()}
              disabled={!online || loading}
              data-testid="catalog-update"
            >
              {loading ? t("catalog.downloading") : t("catalog.download")}
            </button>
          </p>
        )}
        {status === "error" && (
          <p className="error-text" role="alert" data-testid="catalog-error">
            {t("catalog.downloadFailed", { error: error ?? "" })}
          </p>
        )}
        {authHint}
      </div>
    );
  }

  return (
    <section aria-labelledby="catalog-title" data-testid="catalog-panel">
      <h2 id="catalog-title" className="kicker">
        {t("catalog.title")}
      </h2>
      <p data-testid="catalog-state" data-count={count ?? ""} aria-live="polite">
        {stateText}
      </p>
      {missing && !online && (
        <p className="hint" data-testid="catalog-offline-hint">
          {t("catalog.offlineFull")}
        </p>
      )}
      {status === "error" && (
        <p className="error-text" role="alert" data-testid="catalog-error">
          {t("catalog.downloadFailed", { error: error ?? "" })}
        </p>
      )}
      {authHint}
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => void update()}
        disabled={!online || loading}
        data-testid="catalog-update"
      >
        {loading ? t("catalog.downloading") : t("catalog.updateCatalog")}
      </button>
      {!online && !missing && <p className="hint">{t("catalog.updateNeedsNetwork")}</p>}
    </section>
  );
}
