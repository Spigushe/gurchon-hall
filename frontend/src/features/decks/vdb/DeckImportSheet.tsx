import { useId, useRef, useState } from "react";
import { navigate } from "../../../app/routes";
import { LoadingState } from "../../../components/Loading";
import { Sheet, SheetHeader } from "../../../components/Sheet";
import { DeckRefreshStep } from "./DeckRefreshStep";
import { ImportInputStep } from "./ImportInputStep";
import type { ImportSelection, ImportStart, LinkedRefresh } from "./importSheetModel";
import { ImportPreviewStep } from "./ImportPreviewStep";
import { useImportCardIndex } from "./useImportCardIndex";
import { t } from "../../../i18n/translate";

/**
 * Feuille « Importer depuis VDB » (Lot 9, D2, écrans 2 et 3) : une liste
 * collée, un fichier `.txt` ou une adresse VDB, puis l'aperçu. L'appariement
 * lit le catalogue en mémoire de Chercher (`useSearchCatalog`), hors ligne.
 *
 * Un lien vers un deck VDB déjà lié à un deck du compte mène à sa mise à jour
 * (P8, D3, écran 4), dans la même feuille, plutôt qu'à un second import.
 *
 * `start` ouvre la feuille sur un lien copié (Lot 20) : elle le lit sans autre geste.
 */
export function DeckImportSheet({ start, onClose }: { start?: ImportStart; onClose: () => void }) {
  const id = useId();
  const titleId = `${id}-title`;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { index, catalogEmpty } = useImportCardIndex();
  const [selection, setSelection] = useState<ImportSelection | null>(null);
  const [refresh, setRefresh] = useState<LinkedRefresh | null>(
    start?.refresh ? { deck: start.refresh, vdbDeck: null } : null,
  );
  const [text, setText] = useState(start?.text ?? "");
  const [autoRead, setAutoRead] = useState(start !== undefined);

  const preview = (next: ImportSelection) => {
    // Un retour depuis l'aperçu sert à changer la liste : elle ne se relit pas d'elle-même.
    setAutoRead(false);
    setSelection(next);
  };

  const refreshed = () => {
    if (refresh) navigate({ name: "deck", key: refresh.deck.key });
    onClose();
  };

  return (
    <Sheet titleId={titleId} titleRef={titleRef} onClose={onClose} data-testid="deck-import-sheet">
      <SheetHeader
        kicker={refresh ? refresh.deck.name : selection ? t("decks.importPreview") : t("decks.listFileOrLink")}
        title={refresh ? t("decks.refreshFromVdb") : t("decks.importFromVdb")}
        titleId={titleId}
        titleRef={titleRef}
        onClose={onClose}
      />
      {index === null ? (
        <LoadingState caption={t("decks.readingCatalog")} />
      ) : refresh ? (
        <DeckRefreshStep
          deckKey={refresh.deck.key}
          index={index}
          preloaded={refresh.vdbDeck}
          onDone={refreshed}
          onCancel={onClose}
        />
      ) : selection ? (
        <ImportPreviewStep selection={selection} index={index} onBack={() => setSelection(null)} onCancel={onClose} />
      ) : (
        <ImportInputStep
          index={index}
          catalogEmpty={catalogEmpty}
          text={text}
          onTextChange={setText}
          autoRead={autoRead}
          onContinue={preview}
          onRefresh={setRefresh}
          onCancel={onClose}
        />
      )}
    </Sheet>
  );
}
