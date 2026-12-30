import { useId, useRef } from "react";
import { Sheet, SheetHeader } from "../../components/Sheet";
import type { DeckKey } from "../../offline/vtes";
import type { CardIndex } from "../decks/import";
import { DeckRefreshStep } from "../decks/vdb/DeckRefreshStep";
import type { VdbDeckRead } from "../decks/vdb/useReadVdbDeck";

export interface RefreshRequest {
  deckKey: DeckKey;
  index: CardIndex;
  vdbDeck: VdbDeckRead;
}

/** La mise à jour depuis VDB à la place du formulaire, jamais par-dessus (Lot 20, P10). */
export function ReceivedRefreshSheet({ request, onClose }: { request: RefreshRequest; onClose: () => void }) {
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  return (
    <Sheet titleId={titleId} titleRef={titleRef} onClose={onClose} data-testid="game-form-sheet">
      <SheetHeader
        kicker="Partie reçue"
        title="Mettre à jour depuis VDB"
        titleId={titleId}
        titleRef={titleRef}
        onClose={onClose}
      />
      <DeckRefreshStep
        deckKey={request.deckKey}
        index={request.index}
        preloaded={request.vdbDeck}
        onDone={onClose}
        onCancel={onClose}
      />
    </Sheet>
  );
}
