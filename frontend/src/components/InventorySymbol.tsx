import type { CSSProperties } from "react";
import {
  ArchiveIcon,
  ArrowsLeftRightIcon,
  ScanIcon,
  BackpackIcon,
  BookOpenIcon,
  BooksIcon,
  BriefcaseIcon,
  CardsIcon,
  CrownIcon,
  CubeIcon,
  DeskIcon,
  DresserIcon,
  DropIcon,
  FlameIcon,
  FolderIcon,
  GiftIcon,
  HandshakeIcon,
  HeartIcon,
  HouseIcon,
  LockersIcon,
  MoonIcon,
  NotebookIcon,
  PackageIcon,
  ShieldIcon,
  SkullIcon,
  StarIcon,
  StorefrontIcon,
  SuitcaseIcon,
  SwordIcon,
  TagIcon,
  ToolboxIcon,
  TrayIcon,
  TreasureChestIcon,
  TrophyIcon,
  VaultIcon,
  type Icon,
} from "@phosphor-icons/react";
import type { InventoryColor, InventoryIcon } from "../offline/vtes";

/**
 * Pictogramme de chaque valeur de `InventoryIcon` (contrat, Lot 14, A1) : le nom
 * est celui du composant Phosphor en `snake_case`. `Stack` (la Collection dans la
 * barre d'onglets) et `Cards` (le deck, `DeckSymbol`) n'en font pas partie.
 */
const INVENTORY_ICON_COMPONENTS: Record<InventoryIcon, Icon> = {
  notebook: NotebookIcon,
  books: BooksIcon,
  book_open: BookOpenIcon,
  folder: FolderIcon,
  archive: ArchiveIcon,
  package: PackageIcon,
  cube: CubeIcon,
  tray: TrayIcon,
  dresser: DresserIcon,
  lockers: LockersIcon,
  toolbox: ToolboxIcon,
  treasure_chest: TreasureChestIcon,
  vault: VaultIcon,
  briefcase: BriefcaseIcon,
  suitcase: SuitcaseIcon,
  backpack: BackpackIcon,
  house: HouseIcon,
  desk: DeskIcon,
  storefront: StorefrontIcon,
  handshake: HandshakeIcon,
  tag: TagIcon,
  gift: GiftIcon,
  star: StarIcon,
  heart: HeartIcon,
  crown: CrownIcon,
  trophy: TrophyIcon,
  sword: SwordIcon,
  shield: ShieldIcon,
  skull: SkullIcon,
  drop: DropIcon,
  moon: MoonIcon,
  flame: FlameIcon,
};

/**
 * Valeur CSS de chaque teinte de `InventoryColor` : `neutral` et `violet` rendent
 * la rampe neutre et l'accent, les huit autres ont leur token
 * `--color-inventory-<nom>` (`index.css`). Toujours un trait de pictogramme,
 * jamais un aplat (4,5:1 au moins sur `color-bg` et `color-surface`).
 */
const INVENTORY_COLOR_VALUES: Record<InventoryColor, string> = {
  neutral: "var(--color-neutral-300)",
  violet: "var(--color-accent)",
  blue: "var(--color-inventory-blue)",
  cyan: "var(--color-inventory-cyan)",
  green: "var(--color-inventory-green)",
  yellow: "var(--color-inventory-yellow)",
  orange: "var(--color-inventory-orange)",
  red: "var(--color-inventory-red)",
  pink: "var(--color-inventory-pink)",
  brown: "var(--color-inventory-brown)",
};

/**
 * Symbole d'un rangement : pictogramme et teinte choisis par l'utilisateur
 * (P2). Décoratif (`aria-hidden`) : le nom du rangement l'accompagne toujours,
 * à côté ou dans le détail.
 */
export function InventorySymbol({
  icon,
  color,
  size = 18,
}: {
  icon: InventoryIcon;
  color: InventoryColor;
  size?: number;
}) {
  const Component = INVENTORY_ICON_COMPONENTS[icon];
  const style: CSSProperties = { color: INVENTORY_COLOR_VALUES[color] };
  return (
    <span className="inventory-symbol" data-icon={icon} data-color={color} style={style}>
      <Component size={size} aria-hidden="true" />
    </span>
  );
}

/**
 * Symbole d'un deck dans la Collection (P4) : un même pictogramme (`Cards`) pour
 * tous les decks, en trait neutre, que le nom du deck distingue dans le détail.
 */
export function DeckSymbol({ size = 18 }: { size?: number }) {
  return (
    <span className="inventory-symbol inventory-symbol--deck" data-icon="deck">
      <CardsIcon size={size} aria-hidden="true" />
    </span>
  );
}

/**
 * Symbole de « Mes prêts » (Lot 14b, C18) : `ArrowsLeftRight`, qui n'est ni l'un
 * des 32 pictogrammes d'un rangement ni celui d'un deck. Même trait neutre que le
 * deck : le nom « Mes prêts » l'accompagne toujours.
 */
export function LoansSymbol({ size = 18 }: { size?: number }) {
  return (
    <span className="inventory-symbol inventory-symbol--loans" data-icon="loans">
      <ArrowsLeftRightIcon size={size} aria-hidden="true" />
    </span>
  );
}

/** Symbol of “Scans to review” (Lot 22), in the same neutral line. */
export function ScansSymbol({ size = 18 }: { size?: number }) {
  return (
    <span className="inventory-symbol inventory-symbol--loans" data-icon="scans">
      <ScanIcon size={size} aria-hidden="true" />
    </span>
  );
}
