import { useId, useRef, useState } from "react";
import { Sheet, SheetHeader } from "../../components/Sheet";
import type { AppUpdateStore } from "../../offline/core/appUpdate";
import { useAppUpdate, type AppUpdateView } from "../../offline/react";
import {
  APP_UPDATE_FALLBACK,
  appUpdateHeading,
  appUpdateHints,
  appUpdateStatus,
  appUpdateSubtitle,
} from "./appUpdateCopy";
import { ReleaseNotesView } from "./ReleaseNotesView";

/**
 * Popup « nouvelle version » (Lot 12, P5, en bandeau jusqu'au 2026-12-09) :
 * le contenu de la release qui attend, puis « Mettre à jour » en dessous.
 * Feuille basse au téléphone, dialogue centré au bureau (`Sheet`,
 * `sheet--dialog`).
 *
 * Toute la logique est dans `useAppUpdate` : la version qui attend, croisée
 * avec la file. Tant que des saisies attendent leur envoi, « Mettre à jour »
 * reste inactif et la popup dit pourquoi ; le bouton s'active de lui-même
 * quand la file se vide. Des saisies refusées ne bloquent pas et sont dites
 * conservées. « Plus tard », la croix ou Échap la ferment jusqu'au prochain
 * démarrage.
 *
 * Les identifiants de test `app-update-banner` (porté par le contenu de la
 * popup, avec `data-state`), `-apply`, `-later`, `-hint` et `-error` sont ceux
 * du bandeau, gardés pour les e2e.
 */
export function AppUpdateDialog({ store }: { store?: AppUpdateStore } = {}) {
  // Sans `store`, celui de l'application, qu'alimente `registerServiceWorker`.
  const { view, apply, dismiss } = useAppUpdate(store);
  if (view.kind === "hidden") return null;
  return <AppUpdateSheet view={view} apply={apply} dismiss={dismiss} />;
}

function AppUpdateSheet({
  view,
  apply,
  dismiss,
}: {
  view: Exclude<AppUpdateView, { kind: "hidden" }>;
  apply: () => Promise<void>;
  dismiss: () => void;
}) {
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [failed, setFailed] = useState(false);
  const status = appUpdateStatus(view);
  const subtitle = appUpdateSubtitle(view.notes);
  const applying = view.kind === "ready" && view.applying;

  const install = async () => {
    setFailed(false);
    try {
      await apply();
    } catch {
      // Le store a rendu la popup à son état d'avant : on peut réessayer.
      setFailed(true);
    }
  };

  return (
    <Sheet
      titleId={titleId}
      titleRef={titleRef}
      onClose={dismiss}
      className="sheet--dialog app-update-dialog"
      data-testid="app-update-dialog"
    >
      <div className="app-update-dialog__body" data-testid="app-update-banner" data-state={view.kind}>
        <SheetHeader
          kicker="Mise à jour"
          title={appUpdateHeading(view.notes)}
          titleId={titleId}
          titleRef={titleRef}
          onClose={dismiss}
        />
        <div className="app-update-dialog__content">
          {subtitle && <p className="app-update-dialog__subtitle">{subtitle}</p>}
          {view.notes ? <ReleaseNotesView body={view.notes.body} /> : <p>{APP_UPDATE_FALLBACK}</p>}
        </div>
        <div className="app-update-dialog__footer" aria-live="polite">
          {status && (
            <p className="app-update-dialog__status" data-testid="app-update-status">
              {status}
            </p>
          )}
          {appUpdateHints(view).map((hint) => (
            <p key={hint} className="hint" data-testid="app-update-hint">
              {hint}
            </p>
          ))}
          {failed && (
            <p className="error-text" role="alert" data-testid="app-update-error">
              La nouvelle version n'a pas pu s'installer. Réessayez.
            </p>
          )}
          <div className="app-update-dialog__actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={view.kind !== "ready" || applying}
              data-testid="app-update-apply"
              onClick={() => void install()}
            >
              {applying ? "Mise à jour…" : "Mettre à jour"}
            </button>
            <button type="button" className="btn btn-secondary" data-testid="app-update-later" onClick={dismiss}>
              Plus tard
            </button>
          </div>
        </div>
      </div>
    </Sheet>
  );
}
