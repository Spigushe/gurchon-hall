import {
  ArchiveIcon,
  ArrowsClockwiseIcon,
  DownloadSimpleIcon,
  ListChecksIcon,
  PencilSimpleIcon,
  ShareNetworkIcon,
  StackIcon,
} from "@phosphor-icons/react";
import { ActionMenu, ActionMenuItem } from "../../components/ActionMenu";
import type { useGuardedAction } from "../../components/useGuardedAction";
import { useConnectivity } from "../../offline/react";
import { useVtesOffline, type LocalDeck, type LocalDeckCard } from "../../offline/vtes";
import { shareBlockedReason } from "../share/shareModel";
import { DeckDeleteItem } from "./DeckDeleteItem";
import { GameLinkItem, GameLinkOutcome } from "./export/GameLinkCopy";
import { useGameLinkCopy } from "./export/useGameLinkCopy";
import { refreshBlockedReason } from "./vdb/deckRefreshModel";

/** Les actions dont la feuille est tenue par la page. */
export type DeckSheet = "edit" | "export" | "share" | "refresh" | "take";

interface MenuProps {
  deck: LocalDeck;
  action: ReturnType<typeof useGuardedAction>;
  open: (sheet: DeckSheet) => void;
}

/** Lot Import VDB (P7) et Lot 17 (P12) : sans proxy ou archivé, il n'y a rien à prendre ni à assembler. */
function CollectionMenu({ deck, action, open }: MenuProps) {
  return (
    <ActionMenu label="Collection" kicker={deck.name} data-testid="deck-menu-collection">
      <ActionMenuItem
        data-testid="deck-take-stock"
        label="Prendre au stock"
        description="Remplacer des proxies par des exemplaires libres de votre collection."
        icon={<StackIcon size={16} aria-hidden="true" />}
        disabled={action.pending}
        onSelect={() => open("take")}
      />
      <ActionMenuItem
        data-testid="deck-checklist-link"
        label="Checklist d'assemblage"
        description="Préparer le deck carte en main, une case par exemplaire."
        icon={<ListChecksIcon size={16} aria-hidden="true" />}
        to={{ name: "deckChecklist", key: deck.key }}
      />
    </ActionMenu>
  );
}

function ShareMenu({
  deck,
  lines,
  open,
  onCopy,
  onOpen,
}: Pick<MenuProps, "deck" | "open"> & {
  lines: readonly LocalDeckCard[] | undefined;
  onCopy: (link: string) => void;
  onOpen: () => void;
}) {
  const online = useConnectivity();
  const blocked = shareBlockedReason(deck, online);
  return (
    <ActionMenu label="Partager" kicker={deck.name} onOpen={onOpen} data-testid="deck-menu-share">
      {/* Un lien se crée en ligne, y compris pour un deck archivé (Lot 13, D2). */}
      <ActionMenuItem
        data-testid="deck-share"
        label="Partager un lien"
        description="Créer une page publique de la liste."
        icon={<ShareNetworkIcon size={16} aria-hidden="true" />}
        disabled={blocked !== null}
        reason={blocked}
        reasonTestId="deck-share-offline"
        onSelect={() => open("share")}
      />
      <GameLinkItem deck={deck} lines={lines} onCopy={onCopy} />
      {/* L'export ne modifie rien : il reste possible pour un deck archivé (Lot 9, P9). */}
      <ActionMenuItem
        data-testid="deck-export"
        label="Exporter"
        description="Copier ou télécharger la liste aux formats VDB, TWD, JOL ou Lackey."
        icon={<DownloadSimpleIcon size={16} aria-hidden="true" />}
        onSelect={() => open("export")}
      />
    </ActionMenu>
  );
}

/** « Mettre à jour depuis VDB » d'un deck lié (Lot 9, D3) : grisée hors connexion ou archivé. */
function VdbRefreshItem({ deck, action, open }: MenuProps) {
  const online = useConnectivity();
  const blocked = refreshBlockedReason(deck, online);
  return (
    <ActionMenuItem
      data-testid="deck-vdb-refresh"
      label="Mettre à jour depuis VDB"
      description="Relire le deck chez VDB et rapprocher votre liste."
      icon={<ArrowsClockwiseIcon size={16} aria-hidden="true" />}
      disabled={blocked !== null || action.pending}
      reason={blocked}
      reasonProps={deck.archivedAt === null ? { "data-testid": "deck-vdb-refresh-offline" } : undefined}
      onSelect={() => open("refresh")}
    />
  );
}

/** « Archiver » ou « Désarchiver », puis « Supprimer » pour un deck archivé. */
function ArchiveItems({ deck, action }: MenuProps) {
  const { actions } = useVtesOffline();
  const archived = deck.archivedAt !== null;
  const toggle = {
    icon: <ArchiveIcon size={16} aria-hidden="true" />,
    disabled: action.pending,
    onSelect: () => void action.run(() => actions.archiveDeck(deck.key, !archived)),
  };
  return (
    <>
      {archived ? (
        <ActionMenuItem
          key="unarchive"
          data-testid="deck-unarchive"
          label="Désarchiver"
          description="Rendre le deck de nouveau modifiable."
          {...toggle}
        />
      ) : (
        <ActionMenuItem
          key="archive"
          data-testid="deck-archive"
          label="Archiver"
          description="Mettre le deck de côté sans le supprimer."
          {...toggle}
        />
      )}
      {archived && <DeckDeleteItem deck={deck} disabled={action.pending} />}
    </>
  );
}

function EditMenu(props: MenuProps) {
  const { deck, action, open } = props;
  const archived = deck.archivedAt !== null;
  return (
    <ActionMenu label="Éditer" kicker={deck.name} data-testid="deck-menu-edit">
      <ActionMenuItem
        data-testid="deck-edit"
        label="Modifier"
        description="Nom, archétype, notes et autorisation de proxy."
        icon={<PencilSimpleIcon size={16} aria-hidden="true" />}
        disabled={archived || action.pending}
        reason={archived ? "Deck archivé : désarchivez-le pour le modifier." : null}
        onSelect={() => open("edit")}
      />
      {deck.vdbDeckId && <VdbRefreshItem {...props} />}
      <ArchiveItems {...props} />
    </ActionMenu>
  );
}

/**
 * Les actions d'un deck en trois menus, « Éditer », « Collection » et « Partager » :
 * dans l'en-tête au bureau, sous le titre et la légalité au téléphone.
 */
export function DeckMenus({
  lines,
  proxies,
  ...props
}: MenuProps & {
  lines: readonly LocalDeckCard[] | undefined;
  /** Le deck joue au moins un proxy. */
  proxies: boolean;
}) {
  const gameLink = useGameLinkCopy(props.deck.key);
  return (
    <div className="deck-actions">
      <div className="deck-menus" role="group" aria-label="Actions sur le deck">
        <EditMenu {...props} />
        {proxies && props.deck.archivedAt === null && <CollectionMenu {...props} />}
        <ShareMenu deck={props.deck} open={props.open} lines={lines} onCopy={gameLink.copy} onOpen={gameLink.clear} />
      </div>
      <GameLinkOutcome result={gameLink.result} />
    </div>
  );
}
