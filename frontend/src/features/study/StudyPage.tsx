import { useCallback, useId, useState } from "react";
import { useApiClient } from "../../app/apiClientContext";
import { LoadingState } from "../../components/Loading";
import { t } from "../../i18n";
import { useLiveQuery } from "../../offline/react";
import { readLocalAccount, useVtesOffline } from "../../offline/vtes";
import { useScansDb } from "../scan/useScans";
import { StudyDrafts } from "./StudyDrafts";
import { StudyLabelSheet } from "./StudyLabelSheet";
import { StudyPhotoItem } from "./StudyPhotoItem";
import { deletePhoto, imageUrl, relabelPhoto, sendDraft } from "./studyApi";
import { benchText, canStudy, type StudyBench, type StudyPhoto, type StudySource } from "./studyModel";
import { useStudyPhotos } from "./useStudyPhotos";
import "../scan/scans.css";
import "./study.css";

/**
 * Scan study (`#/etude`, Lot 22): the labelled photos that measure the reading of the cards. A
 * tester manages their own; an administrator sees them all, users' scans included.
 */
export function StudyPage() {
  const { db } = useVtesOffline();
  const account = useLiveQuery(useCallback(() => readLocalAccount(db), [db]));
  if (account === undefined) return <LoadingState caption={t("study.loadingAccount")} />;
  return (
    <div className="page study-page" data-testid="study-page">
      <h2 className="page-title">{t("study.title")}</h2>
      {canStudy(account?.role) ? (
        <Study admin={account?.role === "admin"} />
      ) : (
        <p className="hint" data-testid="study-forbidden">
          {t("study.forbidden")}
        </p>
      )}
    </div>
  );
}

function Study({ admin }: { admin: boolean }) {
  const client = useApiClient();
  const scansDb = useScansDb();
  const [source, setSource] = useState<StudySource | null>(null);
  const { data, error, reload, more } = useStudyPhotos(source);
  const [editing, setEditing] = useState<StudyPhoto | null>(null);
  const titleId = useId();

  return (
    <>
      <p className="page-meta">{admin ? t("study.introAdmin") : t("study.introTester")}</p>
      <StudyDrafts
        onSend={async (draft, label, straightened) => {
          await sendDraft(client, draft, label, straightened);
          await scansDb.studyDrafts.delete(draft.id);
          await reload();
        }}
      />
      {error && (
        <p className="error-text" role="alert" data-testid="study-error">
          {error}{" "}
          <button type="button" className="btn btn-secondary" onClick={() => void reload()}>
            {t("study.retry")}
          </button>
        </p>
      )}
      {!data && !error && <LoadingState caption={t("study.loading")} />}
      {data && (
        <>
          <Benches benches={data.benches} />
          <section aria-labelledby={titleId}>
            <h3 id={titleId} className="kicker">
              {t("study.sent", { count: data.total })}
            </h3>
            {admin && <SourceFilter value={source} onChange={setSource} />}
            <ul className="scans-list" data-testid="study-photos">
              {data.items.map((photo) => (
                <StudyPhotoItem
                  key={photo.id}
                  photo={photo}
                  onEdit={() => setEditing(photo)}
                  onDelete={async () => {
                    await deletePhoto(client, photo.id);
                    await reload();
                  }}
                />
              ))}
            </ul>
            {data.items.length < data.total && (
              <button type="button" className="btn btn-secondary" onClick={() => void more()} data-testid="study-more">
                {t("study.more")}
              </button>
            )}
          </section>
        </>
      )}
      {editing && (
        <StudyLabelSheet
          title={t("study.editTitle")}
          photo={
            <img
              className="scan-correction__photo"
              src={imageUrl(editing.id)}
              alt={t("study.cardPhoto", { card: editing.card_name })}
            />
          }
          initial={editing}
          onSave={async ({ card_id, card_set_id, language_code, conditions, note }) => {
            await relabelPhoto(client, editing.id, { card_id, card_set_id, language_code, conditions, note });
            await reload();
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function SourceFilter({ value, onChange }: { value: StudySource | null; onChange: (source: StudySource | null) => void }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{t("study.source")}</label>
      <select
        id={id}
        className="underline-field"
        value={value ?? ""}
        onChange={(event) => onChange((event.target.value || null) as StudySource | null)}
        data-testid="study-source"
      >
        <option value="">{t("study.sourceAll")}</option>
        <option value="study">{t("study.sourceStudy")}</option>
        <option value="user-submitted">{t("study.sourceUsers")}</option>
      </select>
    </div>
  );
}

function Benches({ benches }: { benches: StudyBench[] }) {
  return (
    <details className="study-benches">
      <summary>{t("study.benches")}</summary>
      <ul data-testid="study-benches">
        {benches.map(({ name: code, count, target, user_submitted: fromUsers }) => {
          const { name, hint } = benchText(code);
          return (
            <li key={code}>
              <span className="study-benches__name">{name}</span>
              <span>
                {count} / {target}
                {fromUsers > 0 && code !== "users" && `, ${t("study.fromUsers", { count: fromUsers })}`}
              </span>
              {hint && <span className="page-meta">{hint}</span>}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
