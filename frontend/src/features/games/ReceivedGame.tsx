import { useId, useRef, useState, type ReactNode } from "react";
import { Link } from "../../app/Link";
import { LoadingState } from "../../components/Loading";
import { Sheet, SheetHeader } from "../../components/Sheet";
import { findByKey, useLocalDecks, useLocalGames, type LocalDeck, type LocalGame, type ResourceKey } from "../../offline/vtes";
import { GameForm } from "./GameForm";
import { parseGameLink, type GameLink } from "./gameLink";
import { matchGameDeck, type DeckMatchInput } from "./gameLinkDeck";
import { releaseGameLink, type QueuedGameLink } from "./gameLinkStore";
import { receivedClientRef, type ReceivedInfo } from "./receivedDraft";
import { useDeckMatchData } from "./useDeckMatchData";

const TITLE = "Partie reçue";

/** Feuille d'un message ou d'une attente, avant (ou à la place de) la saisie. */
function NoticeSheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  return (
    <Sheet titleId={titleId} titleRef={titleRef} onClose={onClose} data-testid="received-game-sheet">
      <SheetHeader
        kicker="Master of the Night"
        title={TITLE}
        titleId={titleId}
        titleRef={titleRef}
        onClose={onClose}
      />
      <div className="sheet-form">{children}</div>
    </Sheet>
  );
}

interface Props {
  onClose: () => void;
  onSaved: (key: ResourceKey) => void;
}

/** Les données sont là : doublon et rapprochement se jugent une fois, à l'ouverture. */
function ReceivedForm({
  link,
  data,
  games,
  decks,
  onClose,
  onSaved,
}: Props & {
  link: GameLink;
  data: Pick<DeckMatchInput, "cardsByDeck" | "versions" | "index">;
  games: LocalGame[];
  decks: LocalDeck[];
}) {
  const [received] = useState<ReceivedInfo>(() => ({ link, match: matchGameDeck({ ...data, link, decks }) }));
  const [known] = useState(() => {
    const clientRef = receivedClientRef(link);
    return clientRef ? findByKey(games, `ref:${clientRef}`) : undefined;
  });
  if (!known) return <GameForm initial={{ received }} onClose={onClose} onSaved={onSaved} />;
  return (
    <NoticeSheet onClose={onClose}>
      <p className="quote-block" data-testid="received-game-known">
        Cette partie est déjà enregistrée.
      </p>
      <Link to={{ name: "game", key: known.key }} className="btn btn-primary" onClick={onClose} data-testid="received-game-open">
        Voir la partie
      </Link>
    </NoticeSheet>
  );
}

function ReceivedLink({ link, onClose, onSaved }: Props & { link: GameLink }) {
  const data = useDeckMatchData();
  const games = useLocalGames();
  const decks = useLocalDecks({ state: "all" });
  if (!data || !games || !decks) {
    return (
      <NoticeSheet onClose={onClose}>
        <LoadingState groups={3} caption="Chargement…" />
      </NoticeSheet>
    );
  }
  return <ReceivedForm link={link} data={data} games={games} decks={decks} onClose={onClose} onSaved={onSaved} />;
}

/** La saisie préremplie, ou ce qui l'empêche. */
function ReceivedGame({ query, onClose, onSaved }: Props & { query: string }) {
  const [read] = useState(() => parseGameLink(query));
  if (read.kind === "link") return <ReceivedLink link={read.link} onClose={onClose} onSaved={onSaved} />;
  return (
    <NoticeSheet onClose={onClose}>
      <p className="error-text" role="alert" data-testid="received-game-unsupported">
        Ce lien utilise un format que cette version de Gurchon Hall ne lit pas : aucun champ n'est rempli. Mettez
        l'application à jour, puis renvoyez la partie depuis le jeu.
      </p>
    </NoticeSheet>
  );
}

export function ReceivedSlot({ head, onSaved }: { head: QueuedGameLink | undefined; onSaved: Props["onSaved"] }) {
  if (!head) return null;
  return (
    <ReceivedGame
      key={head.seq}
      query={head.query}
      onClose={() => releaseGameLink(head.seq)}
      onSaved={onSaved}
    />
  );
}
