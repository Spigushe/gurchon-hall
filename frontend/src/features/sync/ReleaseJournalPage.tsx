import { useEffect, useState } from "react";
import { navigate } from "../../app/routes";
import { BackRow } from "../../components/Sheet";
import { compareVersions, loadReleaseJournal, type ReleaseJournal } from "../../offline/releaseNotes";
import { useBrowserOnline } from "../auth/useBrowserOnline";
import { ReleaseBlock } from "./ReleaseNotesView";
import { t } from "../../i18n";

// eslint-disable-next-line react-refresh/only-export-components -- read by the tests
export const JOURNAL_OFFLINE = t("sync.journalOffline");
// eslint-disable-next-line react-refresh/only-export-components -- read by the tests
export const JOURNAL_EMPTY = t("sync.journalEmpty");

/**
 * « Journal des versions » (`#/compte/versions`, D29) : toutes les releases de
 * `release-notes.json`, de la plus récente à la plus ancienne, celle de
 * l'appareil signalée. Hors ligne, la dernière copie lue sur l'appareil.
 */
export function ReleaseJournalPage() {
  const journal = useReleaseJournal();
  return (
    <div className="page release-journal" data-testid="release-journal-page">
      <div>
        <BackRow label={t("sync.account")} onClick={() => navigate({ name: "account" })} data-testid="release-journal-back" />
        <p className="kicker">{t("sync.application")}</p>
      </div>
      <h2 className="page-title">{t("sync.journalTitle")}</h2>
      <JournalContent journal={journal} />
    </div>
  );
}

/** Relu à chaque changement de l'état du réseau ; `null` pendant la première lecture. */
function useReleaseJournal(): ReleaseJournal | null {
  const online = useBrowserOnline();
  const [journal, setJournal] = useState<ReleaseJournal | null>(null);
  useEffect(() => {
    let cancelled = false;
    void loadReleaseJournal().then((read) => {
      if (!cancelled) setJournal(read);
    });
    return () => {
      cancelled = true;
    };
  }, [online]);
  return journal;
}

function JournalContent({ journal }: { journal: ReleaseJournal | null }) {
  if (!journal) return <p className="hint">{t("sync.journalLoading")}</p>;
  if (journal.releases.length === 0) {
    return (
      <p className="account-text" data-testid="release-journal-message">
        {journal.failure === "network" ? JOURNAL_OFFLINE : JOURNAL_EMPTY}
      </p>
    );
  }
  return (
    <div className="release-list">
      {journal.releases.map((release) => (
        <ReleaseBlock
          key={release.tag}
          release={release}
          badge={compareVersions(release.tag, __APP_VERSION__) === 0 ? t("sync.journalCurrent") : undefined}
          data-testid="release-journal-entry"
        />
      ))}
    </div>
  );
}
