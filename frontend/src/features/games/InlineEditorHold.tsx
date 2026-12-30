import { useOpenEditor } from "../../components/openEditors";
import { PendingLinkNotice } from "./PendingLinkNotice";

/**
 * À rendre dans une saisie sur place, hors `Sheet`, tant qu'elle est commencée :
 * elle fait attendre les parties reçues d'un lien et l'annonce (Lot 20, P3).
 */
export function InlineEditorHold() {
  useOpenEditor();
  return <PendingLinkNotice />;
}
