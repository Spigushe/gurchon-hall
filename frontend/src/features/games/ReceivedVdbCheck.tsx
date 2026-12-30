import { useEffect, useRef, useState } from "react";
import { useConnectivity } from "../../offline/react";
import type { DeckVersionCardRow, LocalDeck } from "../../offline/vtes";
import { decklistFromVdbDeck, matchDecklist, type CardIndex } from "../decks/import";
import { useReadVdbDeck, type VdbDeckRead } from "../decks/vdb/useReadVdbDeck";
import { decklistOf, sameDecklist } from "./freezeModel";
import type { RefreshRequest } from "./ReceivedRefreshSheet";

interface Props {
  deck: LocalDeck;
  played: DeckVersionCardRow[];
  index: CardIndex;
  onRefresh: (request: RefreshRequest) => void;
}

const Hint = ({ text }: { text: string }) => (
  <p className="hint" data-testid="received-vdb">
    {text}
  </p>
);

function isPlayedList(vdbDeck: VdbDeckRead, played: DeckVersionCardRow[], index: CardIndex): boolean {
  const match = matchDecklist(decklistFromVdbDeck(vdbDeck).lines, index);
  const cards = match.cards.map(({ card, quantity }) => ({ cardId: card.id, quantity }));
  return match.unmatched.length === 0 && sameDecklist(decklistOf(cards), decklistOf(played));
}

/** Lit le deck chez VDB une fois ; « Enregistrer » n'attend jamais cette lecture. */
function VdbRead({ deck, played, index, onRefresh }: Props) {
  const reader = useReadVdbDeck();
  const [vdbDeck, setVdbDeck] = useState<VdbDeckRead | null>(null);
  const requested = useRef(false);

  useEffect(() => {
    if (requested.current || deck.vdbDeckId === null) return;
    requested.current = true;
    void reader.read(deck.vdbDeckId).then(setVdbDeck);
    // Une seule lecture par montage : `reader` change à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (reader.state.kind === "error") return <Hint text={`Liste non vérifiée chez VDB. ${reader.state.message}`} />;
  if (!vdbDeck) return <Hint text="Vérification de la liste chez VDB…" />;
  if (!isPlayedList(vdbDeck, played, index)) return <Hint text="VDB n'a pas non plus la liste jouée : le deck ne change pas." />;
  return (
    <>
      <Hint text="VDB a la liste jouée : votre deck était en retard." />
      <button
        type="button"
        className="btn btn-secondary"
        data-testid="received-vdb-refresh"
        onClick={() => onRefresh({ deckKey: deck.key, index, vdbDeck })}
      >
        Voir la mise à jour
      </button>
    </>
  );
}

/** Quand les listes diffèrent, relire le deck lié avant de conclure à un écart (P10). */
export function ReceivedVdbCheck(props: Props) {
  const online = useConnectivity();
  const { deck } = props;
  if (deck.vdbDeckId === null) return null;
  if (deck.archivedAt !== null) return <Hint text="Deck archivé : la liste n'est pas vérifiée chez VDB." />;
  if (!online) return <Hint text="Hors connexion : la liste n'est pas vérifiée chez VDB." />;
  return <VdbRead key={deck.key} {...props} />;
}
