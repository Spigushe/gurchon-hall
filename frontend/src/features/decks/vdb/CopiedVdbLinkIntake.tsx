import { Suspense, lazy, useEffect, useState } from "react";
import { getOpenEditors, useOpenEditors } from "../../../components/openEditors";
import { useLocalDecks } from "../../../offline/vtes";
import {
  VDB_IMPORT_EVENT,
  copiedVdbLinkOf,
  markSeen,
  readClipboardQuietly,
  wasSeen,
  type CopiedVdbLink,
} from "./copiedVdbLink";
import { linkedDeckOf, type ImportStart } from "./importSheetModel";
import "./copiedVdbLink.css";
import { t } from "../../../i18n/translate";

const DeckImportSheet = lazy(() => import("./DeckImportSheet").then((m) => ({ default: m.DeckImportSheet })));

const EDITABLE = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/** La proposition : rien ne s'importe sans un clic, puis une validation dans l'aperçu. */
function CopiedLinkBanner({
  link,
  onImport,
  onDismiss,
}: {
  link: CopiedVdbLink;
  onImport: (start: ImportStart) => void;
  onDismiss: () => void;
}) {
  const decks = useLocalDecks({ state: "all" });
  if (decks === undefined) return null;
  const linked = link.vdbDeckId === null ? null : linkedDeckOf(decks, link.vdbDeckId);
  const detail = linked
    ? t("decks.alreadyLinkedShort", { name: linked.name })
    : (link.name ?? t("decks.previewBeforeCreate"));
  return (
    <div className="floating-banner copied-vdb-link" role="status" data-testid="copied-vdb-link">
      <p className="copied-vdb-link__title">{t("decks.copiedVdbLink")}</p>
      <p className="copied-vdb-link__detail">{detail}</p>
      <div className="confirm-row" role="group" aria-label={t("decks.copiedVdbLink")}>
        <button
          type="button"
          className="chip-action chip-action--accent"
          data-testid="copied-vdb-link-import"
          onClick={() => onImport({ text: link.text, refresh: linked?.archivedAt === null ? linked : null })}
        >
          {linked ? t("decks.update") : t("decks.import")}
        </button>
        <button
          type="button"
          className="chip-action chip-action--neutral"
          data-testid="copied-vdb-link-dismiss"
          onClick={onDismiss}
        >
          {t("decks.dismiss")}
        </button>
      </div>
    </div>
  );
}

/**
 * Lien de deck VDB copié (Lot 20) : proposé à l'ouverture de l'application et à
 * chaque retour dessus, ou ouvert dès qu'on le colle hors d'un champ, quelle que
 * soit la page. Le bandeau attend la fin de la saisie en cours. Un composant à
 * part, pour ne pas rendre de nouveau la coquille (voir `GameLinkIntake`).
 */
export function CopiedVdbLinkIntake() {
  const [link, setLink] = useState<CopiedVdbLink | null>(null);
  const [start, setStart] = useState<ImportStart | null>(null);
  const editing = useOpenEditors() > 0;

  useEffect(() => {
    const look = async () => {
      if (document.visibilityState !== "visible") return;
      const text = await readClipboardQuietly();
      if (text === null) return;
      const found = copiedVdbLinkOf(text);
      setLink(found && !wasSeen(found) ? found : null);
    };
    const onLook = () => void look();
    const openOn = (found: CopiedVdbLink | null) => {
      if (found) markSeen(found);
      setLink(null);
      setStart({ text: found?.text ?? "", refresh: null });
    };
    const onRequest = (event: Event) => openOn(copiedVdbLinkOf((event as CustomEvent<string>).detail));
    const onPaste = (event: ClipboardEvent) => {
      if (event.target instanceof Element && event.target.closest(EDITABLE)) return;
      const found = copiedVdbLinkOf(event.clipboardData?.getData("text") ?? "");
      if (found === null) return;
      event.preventDefault();
      if (getOpenEditors() > 0) return setLink(found);
      openOn(found);
    };
    onLook();
    window.addEventListener("focus", onLook);
    document.addEventListener("visibilitychange", onLook);
    document.addEventListener("paste", onPaste);
    window.addEventListener(VDB_IMPORT_EVENT, onRequest);
    return () => {
      window.removeEventListener("focus", onLook);
      document.removeEventListener("visibilitychange", onLook);
      document.removeEventListener("paste", onPaste);
      window.removeEventListener(VDB_IMPORT_EVENT, onRequest);
    };
  }, []);

  // La feuille n'appartient à aucune page : elle se ferme quand on en change,
  // y compris vers le deck créé. Un lien de partie reçu, lui, remet l'adresse en place.
  useEffect(() => {
    if (start === null) return;
    const opened = window.location.hash;
    const onHashChange = () => {
      if (window.location.hash !== opened) setStart(null);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [start]);

  const settle = (next: ImportStart | null) => {
    if (link) markSeen(link);
    setLink(null);
    setStart(next);
  };

  if (start) {
    return (
      <Suspense fallback={null}>
        <DeckImportSheet start={start} onClose={() => setStart(null)} />
      </Suspense>
    );
  }
  if (link === null || editing) return null;
  return <CopiedLinkBanner link={link} onImport={settle} onDismiss={() => settle(null)} />;
}
