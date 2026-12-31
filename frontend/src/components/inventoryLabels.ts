import type { InventoryColor, InventoryIcon } from "../offline/vtes";
import { t } from "../i18n";

/** Noms des teintes, pour la grille de choix et les libellés d'accessibilité. */
export const INVENTORY_COLOR_LABELS: Record<InventoryColor, string> = {
  neutral: t("stock.colorNeutral"),
  violet: t("stock.colorViolet"),
  blue: t("stock.colorBlue"),
  cyan: t("stock.colorCyan"),
  green: t("stock.colorGreen"),
  yellow: t("stock.colorYellow"),
  orange: t("stock.colorOrange"),
  red: t("stock.colorRed"),
  pink: t("stock.colorPink"),
  brown: t("stock.colorBrown"),
};

/** Noms des pictogrammes, pour la grille de choix (lecteur d'écran). */
export const INVENTORY_ICON_LABELS: Record<InventoryIcon, string> = {
  notebook: t("stock.iconNotebook"),
  books: t("stock.iconBooks"),
  book_open: t("stock.iconBookOpen"),
  folder: t("stock.iconFolder"),
  archive: t("stock.iconArchive"),
  package: t("stock.iconPackage"),
  cube: t("stock.iconCube"),
  tray: t("stock.iconTray"),
  dresser: t("stock.iconDresser"),
  lockers: t("stock.iconLockers"),
  toolbox: t("stock.iconToolbox"),
  treasure_chest: t("stock.iconTreasureChest"),
  vault: t("stock.iconVault"),
  briefcase: t("stock.iconBriefcase"),
  suitcase: t("stock.iconSuitcase"),
  backpack: t("stock.iconBackpack"),
  house: t("stock.iconHouse"),
  desk: t("stock.iconDesk"),
  storefront: t("stock.iconStorefront"),
  handshake: t("stock.iconHandshake"),
  tag: t("stock.iconTag"),
  gift: t("stock.iconGift"),
  star: t("stock.iconStar"),
  heart: t("stock.iconHeart"),
  crown: t("stock.iconCrown"),
  trophy: t("stock.iconTrophy"),
  sword: t("stock.iconSword"),
  shield: t("stock.iconShield"),
  skull: t("stock.iconSkull"),
  drop: t("stock.iconDrop"),
  moon: t("stock.iconMoon"),
  flame: t("stock.iconFlame"),
};
