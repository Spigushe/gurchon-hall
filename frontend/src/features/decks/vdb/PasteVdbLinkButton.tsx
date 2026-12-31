import { ClipboardTextIcon } from "@phosphor-icons/react";
import { requestVdbImport } from "./copiedVdbLink";
import { t } from "../../../i18n/translate";

/**
 * « Coller un lien VDB », sur l'accueil mobile (Lot 20) : le geste qu'exigent
 * Safari et Firefox pour lire le presse-papiers. Lecture refusée ou autre contenu,
 * la feuille d'import s'ouvre sur son champ vide.
 */
export function PasteVdbLinkButton() {
  const paste = async () => {
    let text = "";
    try {
      text = await navigator.clipboard.readText();
    } catch {
      // Le champ de la feuille reste la voie de secours.
    }
    requestVdbImport(text);
  };
  return (
    <button type="button" className="btn-text home-paste-link" data-testid="home-paste-vdb" onClick={() => void paste()}>
      <ClipboardTextIcon size={16} aria-hidden="true" />
      {t("decks.pasteVdbLink")}
    </button>
  );
}
