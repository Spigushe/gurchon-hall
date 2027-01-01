import { useState } from "react";
import { useGuardedAction } from "../../components/useGuardedAction";
import { formatDate, t } from "../../i18n";
import { cardSetLabelById } from "../../labels";
import { BetaTag } from "../scan/BetaTag";
import { useCardSetOptions } from "../stock/useCardSetOptions";
import { imageUrl } from "./studyApi";
import { CONDITIONS, shotLine, type StudyPhoto } from "./studyModel";

/** A photo of the study: the image, its label, how it was taken and what the device had read. */
export function StudyPhotoItem({
  photo,
  onEdit,
  onDelete,
}: {
  photo: StudyPhoto;
  onEdit: () => void;
  onDelete: () => Promise<unknown>;
}) {
  const cardSets = useCardSetOptions();
  const action = useGuardedAction();
  const [deleting, setDeleting] = useState(false);
  const setLabel = (id: number | null) => (id === null ? t("study.unknownSet") : cardSetLabelById(id, cardSets.byId));
  const conditions = CONDITIONS.filter(({ code }) => photo.conditions.includes(code)).map(({ label }) => label);
  const lines = [conditions.join(", "), photo.note, shotLine(photo)].filter(Boolean);

  return (
    <li className="scan-item" data-testid="study-photo" data-source={photo.source}>
      <img
        className="scan-item__photo"
        src={imageUrl(photo.id)}
        alt={t("study.cardPhoto", { card: photo.card_name })}
        loading="lazy"
      />
      <div className="scan-item__main">
        <p className="scan-item__name">{photo.card_name}</p>
        <p className="scan-item__meta">
          {photo.language_code ?? t("study.unknownLanguage")} · {setLabel(photo.card_set_id)}
        </p>
        <Reading photo={photo} setLabel={setLabel} />
        {lines.map((line) => (
          <p key={line} className="scan-item__meta">
            {line}
          </p>
        ))}
        <Origin photo={photo} />
        <div className="scan-item__actions">
          <button type="button" className="btn btn-secondary" onClick={onEdit} data-testid="study-edit">
            {t("study.edit")}
          </button>
          <button
            type="button"
            className="btn-danger-text"
            disabled={action.pending}
            onClick={() => (deleting ? void action.run(onDelete) : setDeleting(true))}
            data-testid="study-delete"
          >
            {deleting ? t("study.confirmDelete") : t("study.delete")}
          </button>
        </div>
        {action.error && (
          <p className="error-text" role="alert">
            {action.error}
          </p>
        )}
      </div>
    </li>
  );
}

/** What the device had proposed for a user's scan. */
function Reading({ photo, setLabel }: { photo: StudyPhoto; setLabel: (id: number | null) => string }) {
  const { reading, outcome } = photo;
  if (!reading) return null;
  const proposed = [
    reading.card_name ?? t("study.nothing"),
    reading.language_code ?? t("study.languageNotRead"),
    setLabel(reading.card_set_id),
  ].join(" · ");
  return (
    <p className="scan-item__meta" data-testid="study-reading">
      {outcome === "validated" ? t("study.validated") : t("study.corrected", { reading: proposed })}
    </p>
  );
}

function Origin({ photo }: { photo: StudyPhoto }) {
  const { person } = photo;
  return (
    <p className="scan-item__meta">
      {photo.source === "user-submitted" && <span className="beta-tag">{t("study.user")}</span>} {photo.beta && <BetaTag />}{" "}
      {formatDate(new Date(photo.created_at), { dateStyle: "short", timeZone: "UTC" })}
      {person && (
        <span data-testid="study-person">
          {" · "}
          {person.username} ({person.email})
        </span>
      )}
    </p>
  );
}
