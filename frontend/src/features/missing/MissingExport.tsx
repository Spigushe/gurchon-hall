import { useId, useRef, useState } from "react";
import { CopyIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import { browserClipboard, copyText, downloadText, exportFileName, type CopyOutcome } from "../decks/export/exportFile";
import { exportCount } from "./missingModel";

const COPY_MESSAGES: Record<CopyOutcome, string> = {
  copied: "Liste copiée dans le presse-papiers.",
  fallback: "Copie automatique impossible : le texte est sélectionné, copiez-le à la main ou téléchargez le fichier.",
};

/**
 * Un export des manques (Lot 17, P5) : lignes « 3x Nom », copiées ou
 * téléchargées en `.txt` comme l'export d'un deck (`features/decks/export/`).
 * Rien à exporter : les deux actions sont grisées.
 */
export function MissingExport({
  title,
  hint,
  text,
  baseName,
  scope,
  testId,
}: {
  title: string;
  hint: string;
  text: string;
  /** Nom du fichier sans extension (« Liste de recherche »). */
  baseName: string;
  /** Deck de la vue, ajouté au nom du fichier ; `null` pour tous les decks. */
  scope: string | null;
  testId: string;
}) {
  const id = useId();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [outcome, setOutcome] = useState<CopyOutcome | "downloaded" | null>(null);
  const fileName = exportFileName(baseName, null, undefined, scope);
  const count = exportCount(text);
  const empty = text === "";

  const copy = async () => {
    const result = await copyText(text, browserClipboard());
    if (result === "fallback") {
      textRef.current?.focus();
      textRef.current?.select();
    }
    setOutcome(result);
  };

  const download = () => {
    downloadText(text, fileName);
    setOutcome("downloaded");
  };

  return (
    <section className="missing-export" data-testid={testId}>
      <h4 className="missing-export__title">{title}</h4>
      <p className="hint">{hint}</p>
      <p className="hint" data-testid={`${testId}-count`}>
        {empty ? "Rien à exporter." : `${count.cards} ${count.cards > 1 ? "cartes" : "carte"}, ${count.copies} ${count.copies > 1 ? "exemplaires" : "exemplaire"}.`}
      </p>
      <label htmlFor={`${id}-text`} className="sr-only">
        {title}
      </label>
      <textarea
        id={`${id}-text`}
        ref={textRef}
        className="underline-field missing-export__text"
        value={text}
        readOnly
        spellCheck={false}
        rows={5}
        data-testid={`${testId}-text`}
      />
      <div className="confirm-row" role="group" aria-label={title}>
        <button type="button" className="btn btn-primary" disabled={empty} data-testid={`${testId}-copy`} onClick={() => void copy()}>
          <CopyIcon size={16} />
          Copier
        </button>
        <button type="button" className="btn btn-secondary" disabled={empty} data-testid={`${testId}-download`} onClick={download}>
          <DownloadSimpleIcon size={16} />
          Télécharger (.txt)
        </button>
      </div>
      <p className="hint" aria-live="polite" data-testid={`${testId}-outcome`} data-outcome={outcome ?? undefined}>
        {outcome === "downloaded" ? `Fichier ${fileName} téléchargé.` : outcome ? COPY_MESSAGES[outcome] : ""}
      </p>
    </section>
  );
}
