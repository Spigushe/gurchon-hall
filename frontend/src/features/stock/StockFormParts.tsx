import type { ReactNode, RefObject } from "react";
import { Pill } from "../../components/Pill";
import { BackRow, SheetFooter, SheetHeader } from "../../components/Sheet";
import { CATEGORY_LABELS } from "../../labels";
import type { LocalStockLine } from "../../offline/vtes";
import { t } from "../../i18n";

/**
 * Pièces communes aux feuilles de la Collection qui écrivent du stock : création
 * d'une entrée (`StockForm`), feuille d'une ligne (`StockLineSheet`) et transfert
 * (`StockTransferForm`). Bureau : en-tête de feuille et pied à deux actions ;
 * mobile : ligne de retour, titre dans le formulaire, pilule seule.
 */

interface HeadingProps {
  isDesktop: boolean;
  /** Petit titre au-dessus (« Modifier une entrée ») ; absent pour une saisie neuve. */
  kicker?: string;
  title: ReactNode;
  /** Texte du retour mobile (« Collection »). */
  backLabel: string;
  category?: LocalStockLine["category"];
  /** Identifiant de test du titre, quand c'est une carte. */
  titleTestId?: string;
  titleId: string;
  titleRef: RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
}

/** Bureau : en-tête de feuille ; mobile : ligne de retour (le titre est dans le formulaire, `MobileTitle`). */
export function SheetHeading({
  isDesktop,
  kicker,
  title,
  backLabel,
  category,
  titleTestId,
  titleId,
  titleRef,
  onClose,
}: HeadingProps) {
  if (!isDesktop) return <BackRow label={backLabel} onClick={onClose} />;
  return (
    <>
      <SheetHeader
        kicker={kicker}
        title={titleTestId ? <span data-testid={titleTestId}>{title}</span> : title}
        titleId={titleId}
        titleRef={titleRef}
        onClose={onClose}
      />
      {category && <p className="page-meta">{CATEGORY_LABELS[category]}</p>}
    </>
  );
}

/** Titre mobile, dans le formulaire : la carte, ou l'intitulé de la feuille. */
export function MobileTitle({
  kicker,
  title,
  category,
  titleTestId,
  titleId,
  titleRef,
}: Pick<HeadingProps, "kicker" | "title" | "category" | "titleTestId" | "titleId" | "titleRef">) {
  const heading = (
    <h2
      id={titleId}
      ref={titleRef}
      tabIndex={-1}
      className="sheet__title sheet__title--large"
      data-testid={titleTestId}
    >
      {title}
    </h2>
  );
  if (!kicker) return heading;
  return (
    <div>
      <p className="kicker">{kicker}</p>
      {heading}
      {category && <p className="page-meta">{CATEGORY_LABELS[category]}</p>}
    </div>
  );
}

/**
 * Pied : bureau, « Annuler » et le bouton principal avec ⌘↵ ; mobile, la pilule
 * seule et l'indication hors ligne. `kind` choisit l'identifiant de test du bouton
 * principal (écrit en toutes lettres : le recensement des `data-testid` les lit).
 */
export function SheetActions({
  isDesktop,
  label,
  pending,
  kind,
  onCancel,
  disabled = false,
}: {
  isDesktop: boolean;
  label: string;
  pending: boolean;
  kind: "form" | "transfer";
  onCancel: () => void;
  disabled?: boolean;
}) {
  const off = pending || disabled;
  if (isDesktop) {
    return kind === "transfer" ? (
      <SheetFooter onCancel={onCancel} primaryLabel={label} primaryDisabled={off} primaryTestId="stock-transfer-submit" />
    ) : (
      <SheetFooter
        onCancel={onCancel}
        primaryLabel={label}
        primaryDisabled={off}
        primaryTestId="stock-form-submit"
        primaryTour="stock-form-submit"
      />
    );
  }
  return (
    <div className="sheet-form__footer">
      {kind === "transfer" ? (
        <Pill type="submit" disabled={off} data-testid="stock-transfer-submit">
          {label}
        </Pill>
      ) : (
        <Pill type="submit" disabled={off} data-testid="stock-form-submit" data-tour="stock-form-submit">
          {label}
        </Pill>
      )}
      <p className="floating-hint">{t("stock.savedLocally")}</p>
    </div>
  );
}
