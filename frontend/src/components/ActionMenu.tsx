import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type Ref,
  type ReactNode,
  type RefObject,
} from "react";
import { CaretDownIcon } from "@phosphor-icons/react";
import { Link } from "../app/Link";
import type { Route } from "../app/routes";
import { Sheet, SheetHeader } from "./Sheet";
import { useIsDesktop } from "./useIsDesktop";

interface MenuContextValue {
  /** Feuille au téléphone, panneau déroulant au bureau. */
  asSheet: boolean;
  /** Ferme le menu, rend le focus à son bouton, puis lance l'action. */
  select: (action?: () => void) => void;
}

const MenuContext = createContext<MenuContextValue>({ asSheet: false, select: (action) => action?.() });

const ENABLED_ITEMS = ".action-menu__item:not([disabled])";

/** Menu déroulant ouvert : premier élément focalisé, fermeture au clic dehors et à Échap. */
function useDropdown(
  open: boolean,
  close: () => void,
  rootRef: RefObject<HTMLDivElement | null>,
  toggleRef: RefObject<HTMLButtonElement | null>,
) {
  useEffect(() => {
    if (!open) return;
    rootRef.current?.querySelector<HTMLElement>(ENABLED_ITEMS)?.focus();
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      close();
      toggleRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close, rootRef, toggleRef]);
}

/** La liste des actions au téléphone : une feuille titrée comme le bouton. */
function MenuSheet({
  label,
  kicker,
  onClose,
  children,
}: {
  label: string;
  kicker?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  return (
    <Sheet titleId={titleId} titleRef={titleRef} onClose={onClose} data-testid="action-menu-sheet">
      <SheetHeader kicker={kicker} title={label} titleId={titleId} titleRef={titleRef} onClose={onClose} />
      <div className="action-menu__list">{children}</div>
    </Sheet>
  );
}

/**
 * Bouton qui regroupe des actions (`ActionMenuItem`) : panneau déroulant au bureau,
 * feuille avec une courte explication par action au téléphone. Les enfants ne
 * sont montés que menu ouvert. Pas de rôle `menu` : une action peut déplier sa
 * confirmation (texte, liens, boutons), qui n'y aurait pas sa place.
 */
export function ActionMenu({
  label,
  kicker,
  onOpen,
  children,
  "data-testid": testId,
}: {
  label: string;
  /** Surtitre de la feuille au téléphone. */
  kicker?: ReactNode;
  onOpen?: () => void;
  children: ReactNode;
  "data-testid": string;
}) {
  const asSheet = !useIsDesktop();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [close] = useState(() => () => setOpen(false));
  useDropdown(open && !asSheet, close, rootRef, toggleRef);

  const toggle = () => {
    // Safari ne focalise pas un bouton au clic : la feuille doit pouvoir lui rendre le focus.
    toggleRef.current?.focus();
    if (!open) onOpen?.();
    setOpen(!open);
  };
  const select = (action?: () => void) => {
    toggleRef.current?.focus();
    close();
    action?.();
  };
  // La tabulation sort du panneau : il se ferme. Un clic dehors est traité par `useDropdown`.
  const onBlur = (event: ReactFocusEvent) => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
  };

  return (
    <MenuContext.Provider value={{ asSheet, select }}>
      <div className="action-menu" ref={rootRef} onBlur={asSheet ? undefined : onBlur}>
        <button
          ref={toggleRef}
          type="button"
          className="btn btn-secondary action-menu__toggle"
          aria-haspopup={asSheet ? "dialog" : undefined}
          aria-expanded={open}
          aria-controls={open && !asSheet ? panelId : undefined}
          data-testid={testId}
          onClick={toggle}
        >
          {label}
          <CaretDownIcon size={12} aria-hidden="true" />
        </button>
        {open &&
          (asSheet ? (
            <MenuSheet label={label} kicker={kicker} onClose={close}>
              {children}
            </MenuSheet>
          ) : (
            <div id={panelId} className="action-menu__panel" role="group" aria-label={label}>
              {children}
            </div>
          ))}
      </div>
    </MenuContext.Provider>
  );
}

interface ItemProps {
  label: string;
  /** Courte explication, affichée dans la feuille du téléphone. */
  description: string;
  icon?: ReactNode;
  disabled?: boolean;
  /** Pourquoi l'action est indisponible, écrit sous elle. */
  reason?: string | null;
  /** `data-testid` du paragraphe de la raison, sous les deux formes que lit le recensement. */
  reasonTestId?: string;
  reasonProps?: { "data-testid"?: string };
  onSelect?: () => void;
  /** L'action déplie sa suite sous elle : le menu reste ouvert. */
  keepOpen?: boolean;
  expanded?: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  /** L'action est un lien vers une route. */
  to?: Route;
  "data-testid": string;
}

/** Une action d'un `ActionMenu` ; indisponible, elle reste visible, grisée, sa raison dessous. */
export function ActionMenuItem({
  label,
  description,
  icon,
  disabled = false,
  reason,
  reasonTestId,
  reasonProps = { "data-testid": reasonTestId },
  onSelect,
  keepOpen = false,
  expanded,
  buttonRef,
  to,
  "data-testid": testId,
}: ItemProps) {
  const { asSheet, select } = useContext(MenuContext);
  const id = useId();
  const described = [asSheet ? `${id}-description` : null, reason ? `${id}-reason` : null].filter(Boolean).join(" ");
  const shared = {
    className: "action-menu__item",
    "aria-labelledby": `${id}-label`,
    "aria-describedby": described || undefined,
    "data-testid": testId,
  };
  const content = (
    <>
      {icon}
      <span className="action-menu__text">
        <span id={`${id}-label`}>{label}</span>
        {asSheet && (
          <span id={`${id}-description`} className="action-menu__description">
            {description}
          </span>
        )}
      </span>
    </>
  );
  return (
    <div className="action-menu__entry">
      {to ? (
        <Link to={to} {...shared} onClick={() => select(onSelect)}>
          {content}
        </Link>
      ) : (
        <button
          type="button"
          {...shared}
          disabled={disabled}
          title={reason ?? undefined}
          ref={buttonRef}
          aria-expanded={expanded}
          onClick={keepOpen ? onSelect : () => select(onSelect)}
        >
          {content}
        </button>
      )}
      {reason && (
        <p id={`${id}-reason`} className="hint action-menu__reason" {...reasonProps}>
          {reason}
        </p>
      )}
    </div>
  );
}
