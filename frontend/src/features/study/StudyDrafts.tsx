import { useCallback, useEffect, useId, useState, type ChangeEvent } from "react";
import { CameraIcon, ImagesIcon } from "@phosphor-icons/react";
import { Switch } from "../../components/Switch";
import { formatNumber, t } from "../../i18n";
import { useLiveQuery } from "../../offline/react";
import { addStudyDraft, type StudyDraft } from "../../offline/vtes";
import { importPhoto } from "../scan/camera";
import { ScanCamera } from "../scan/ScanCamera";
import { ScanPhoto } from "../scan/ScanPhoto";
import { useScansDb } from "../scan/useScans";
import { straighten } from "./straightenClient";
import type { Straightened } from "./straightenPhoto";
import { StudyLabelSheet } from "./StudyLabelSheet";
import type { StudyLabel } from "./studyModel";

type Send = (draft: StudyDraft, label: StudyLabel, straightened?: number) => Promise<unknown>;

/** The photos taken and not labelled yet: they wait on the device. */
export function StudyDrafts({ onSend }: { onSend: Send }) {
  const db = useScansDb();
  const query = useCallback(() => db.studyDrafts.orderBy("takenAt").toArray(), [db]);
  const drafts = useLiveQuery(query) ?? [];
  const [shooting, setShooting] = useState(false);
  const [labelling, setLabelling] = useState<StudyDraft | null>(null);
  const [failed, setFailed] = useState(0);
  const importId = useId();

  const importFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    setFailed(0);
    for (const file of [...(input.files ?? [])]) {
      try {
        await addStudyDraft(db, await importPhoto(file), { capture: "gallery" });
      } catch {
        setFailed((count) => count + 1);
      }
    }
    // Emptied so that the same photos can be chosen again.
    input.value = "";
  };

  return (
    <section className="study-drafts">
      <div className="scans-view__actions">
        <button type="button" className="btn btn-primary" onClick={() => setShooting(true)} data-testid="study-shoot">
          <CameraIcon size={18} aria-hidden="true" />
          {t("study.shoot")}
        </button>
        <label htmlFor={importId} className="btn btn-secondary scans-view__import">
          <ImagesIcon size={18} aria-hidden="true" />
          {t("scan.choosePhotos")}
          <input
            id={importId}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(event) => void importFiles(event)}
            data-testid="study-import"
          />
        </label>
      </div>
      {failed > 0 && (
        <p className="error-text" role="alert">
          {t("scan.importFailed", { count: failed })}
        </p>
      )}
      {drafts.length > 0 && (
        <>
          <p className="page-meta" data-testid="study-drafts-count">
            {t("study.toLabel", { count: drafts.length })}
          </p>
          <ul className="study-drafts__list">
            {drafts.map((draft, index) => (
              <li key={draft.id}>
                <button
                  type="button"
                  className="study-drafts__open"
                  aria-label={t("study.labelPhoto", { number: index + 1 })}
                  onClick={() => setLabelling(draft)}
                  data-testid="study-draft"
                >
                  <ScanPhoto scan={draft} className="scan-item__photo" />
                </button>
                <button
                  type="button"
                  className="btn-danger-text"
                  onClick={() => void db.studyDrafts.delete(draft.id)}
                  data-testid="study-draft-delete"
                >
                  {t("study.delete")}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {shooting && (
        <ScanCamera onPhoto={(photo, shot) => addStudyDraft(db, photo, shot)} onClose={() => setShooting(false)} />
      )}
      {labelling && <DraftLabel draft={labelling} onSend={onSend} onClose={() => setLabelling(null)} />}
    </section>
  );
}

const STATUS = {
  searching: t("study.searching"),
  straight: t("study.straight"),
  notFound: t("study.notFound"),
  failed: t("study.failed"),
};

/** Labels a photo while its card is set upright; the tester can still send it as it was taken. */
function DraftLabel({ draft, onSend, onClose }: { draft: StudyDraft; onSend: Send; onClose: () => void }) {
  const id = useId();
  const [job] = useState(() => straighten(draft.photo));
  const [result, setResult] = useState<Straightened | null>(null);
  const [asTaken, setAsTaken] = useState(false);
  useEffect(() => {
    let left = false;
    void job.then((done) => !left && setResult(done));
    return () => {
      left = true;
    };
  }, [job]);

  const sentAs = (done: Straightened | null) => (done?.status === "turned" && !asTaken ? done : null);

  return (
    <StudyLabelSheet
      title={t("study.labelTitle")}
      photo={
        <>
          <ScanPhoto
            scan={{ id: draft.id, photo: sentAs(result)?.photo ?? draft.photo }}
            className="scan-correction__photo"
          />
          {result?.status === "turned" ? (
            <Switch
              id={id}
              checked={!asTaken}
              onChange={(checked) => setAsTaken(!checked)}
              label={t("study.turned", { angle: formatNumber(result.angle, { maximumFractionDigits: 1 }) })}
              hint={t("study.turnedHint")}
              data-testid="study-straighten"
            />
          ) : (
            <p className="hint" role="status" data-testid="study-straighten-status">
              {STATUS[result?.status ?? "searching"]}
            </p>
          )}
        </>
      }
      onSave={async (label) => {
        const turned = sentAs(await job);
        await onSend({ ...draft, photo: turned?.photo ?? draft.photo }, label, turned?.angle);
      }}
      onClose={onClose}
    />
  );
}
