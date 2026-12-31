import { useEffect, useState } from "react";
import { ClipboardTextIcon } from "@phosphor-icons/react";
import { clipboardNeedsGesture, requestVdbImport } from "./copiedVdbLink";
import { t } from "../../../i18n/translate";

/**
 * « Coller un lien VDB », sur l'accueil mobile (Lot 20) : le geste qu'exigent
 * Safari et Firefox pour lire le presse-papiers. Absent là où l'application propose
 * d'elle-même le lien copié, comme Chrome sur Android (v2.7.1). Lecture refusée ou autre contenu,
 * la feuille d'import s'ouvre sur son champ vide.
 */
export function PasteVdbLinkButton() {
  const [needed, setNeeded] = useState(false);
  useEffect(() => {
    let live = true;
    void clipboardNeedsGesture().then((value) => {
      if (live) setNeeded(value);
    });
    return () => {
      live = false;
    };
  }, []);

  const paste = async () => {
    let text = "";
    try {
      text = await navigator.clipboard.readText();
    } catch {
      // Le champ de la feuille reste la voie de secours.
    }
    requestVdbImport(text);
  };
  if (!needed) return null;
  return (
    <button type="button" className="btn btn-secondary btn--pill home-paste-link" data-testid="home-paste-vdb" onClick={() => void paste()}>
      <ClipboardTextIcon size={16} aria-hidden="true" />
      {t("decks.pasteVdbLink")}
    </button>
  );
}
