import { useSyncStatus } from "../../offline/react";
import { formatTime } from "../../labels";
import { t } from "../../i18n";

export type SyncState = "offline" | "syncing" | "pending" | "synced";

/**
 * Hors ligne, en cours d'envoi, en attente d'un nouvel essai, ou tout à jour.
 * Les refusées sont comptées à part : elles n'empêchent pas la file de passer,
 * mais elles ne doivent jamais passer inaperçues.
 *
 * Monté en permanence dans la coquille (visuellement masqué depuis le Lot 5,
 * `App.tsx`) : le détail visible et l'action de synchronisation manuelle
 * vivent sur la page `#/synchronisation` (`SyncPage`).
 */
export function SyncStatusBar() {
  const status = useSyncStatus();

  const state: SyncState = !status.online
    ? "offline"
    : status.running || status.sending > 0
      ? "syncing"
      : status.pending > 0
        ? "pending"
        : "synced";

  const count = status.pending;
  const label = {
    offline: count > 0 ? t("sync.barOfflinePending", { count }) : t("sync.barOfflineEmpty"),
    syncing: t("sync.barSyncing", { count }),
    pending: !status.lastError
      ? t("sync.pendingOperations", { count })
      : status.nextRetryAt
        ? t("sync.barServerRetry", { count, time: formatTime(status.nextRetryAt) })
        : t("sync.barServerDown", { count }),
    synced: t("sync.upToDate"),
  }[state];

  return (
    <section
      className="sync-bar"
      aria-label={t("sync.barLabel")}
      aria-live="polite"
      data-testid="sync-status"
      data-state={state}
      data-pending={status.pending}
      data-rejected={status.rejected}
    >
      <span data-testid="sync-label">{label}</span>
      {status.rejected > 0 && (
        <strong data-testid="sync-rejected-count">{t("common.rejectedCount", { count: status.rejected })}</strong>
      )}
    </section>
  );
}
