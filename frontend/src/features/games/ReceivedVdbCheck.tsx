import { useEffect, useRef, useState } from "react";
import { useConnectivity } from "../../offline/react";
import type { DeckVersionCardRow, LocalDeck } from "../../offline/vtes";
import { decklistFromVdbDeck, matchDecklist, type CardIndex } from "../decks/import";
import { useReadVdbDeck, type VdbDeckRead } from "../decks/vdb/useReadVdbDeck";
import { decklistOf, sameDecklist } from "./freezeModel";
import type { RefreshRequest } from "./ReceivedRefreshSheet";
import { t } from "../../i18n/translate";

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

  if (reader.state.kind === "error") return <Hint text={t("games.vdbUnchecked", { reason: reader.state.message })} />;
  if (!vdbDeck) return <Hint text={t("games.vdbChecking")} />;
  if (!isPlayedList(vdbDeck, played, index)) return <Hint text={t("games.vdbNotEither")} />;
  return (
    <>
      <Hint text={t("games.vdbHasPlayed")} />
      <button
        type="button"
        className="btn btn-secondary"
        data-testid="received-vdb-refresh"
        onClick={() => onRefresh({ deckKey: deck.key, index, vdbDeck })}
      >
        {t("games.viewUpdate")}
      </button>
    </>
  );
}

/** Quand les listes diffèrent, relire le deck lié avant de conclure à un écart (P10). */
export function ReceivedVdbCheck(props: Props) {
  const online = useConnectivity();
  const { deck } = props;
  if (deck.vdbDeckId === null) return null;
  if (deck.archivedAt !== null) return <Hint text={t("games.vdbArchived")} />;
  if (!online) return <Hint text={t("games.vdbOffline")} />;
  return <VdbRead key={deck.key} {...props} />;
}
