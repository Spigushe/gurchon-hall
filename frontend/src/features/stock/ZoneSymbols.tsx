import { useEffect, useId, useRef, useState } from "react";
import { DeckSymbol, InventorySymbol, LoansSymbol } from "../../components/InventorySymbol";
import type { InventoryKey } from "../../offline/vtes";
import type { ZoneDetail } from "./stockLinesModel";
import { t } from "../../i18n";

/**
 * Zone des symboles d'une ligne de la Collection (Lot 14, D1, P3 et P4) : un
 * symbole par rangement qui contient la carte et un par deck qui en joue des
 * exemplaires réels. « Non rangé » n'a pas de symbole : une ligne qui n'est que là
 * n'affiche rien.
 *
 * Le détail (« Classeur Échanges : 2 libres », « Deck Banu Princes : 2 joués »)
 * s'ouvre au survol au bureau (CSS, aussi au focus clavier) et à l'appui sur la
 * zone au téléphone, où le survol n'existe pas. Il reste dans le DOM, replié par
 * la CSS, et le nom accessible du bouton le répète pour un lecteur d'écran.
 * L'appui fait basculer `aria-expanded` ; un choix, un appui ailleurs ou Échap
 * le replient (recette du 2026-12-08).
 *
 * Le nom d'un rangement, dans le détail, filtre la Collection sur lui
 * (`onShowInventory`, recette R2 du 2026-12-07) ; celui d'un deck reste du texte.
 */
export function ZoneSymbols({
  details,
  who,
  onShowInventory,
  onShowLoans,
}: {
  details: readonly ZoneDetail[];
  who: string;
  onShowInventory?: (key: InventoryKey) => void;
  /** Ouvre « Mes prêts » depuis le nom de la zone des prêts. */
  onShowLoans?: () => void;
}) {
  const [open, setOpen] = useState(false);
  // Replié par un choix (nom, deuxième appui, clic ailleurs, Échap) : au bureau, le survol ne
  // le rouvre qu'une fois la souris sortie de la zone puis revenue (CSS, `data-dismissed`).
  const [dismissed, setDismissed] = useState(false);
  const detailId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const detailRef = useRef<HTMLUListElement>(null);
  const close = () => {
    setOpen(false);
    setDismissed(true);
  };
  // Au téléphone le détail s'ouvre sous les symboles, souvent en bas de liste, derrière la pilule
  // et la barre d'onglets : on le fait défiler dans la vue (marge réservée par la CSS).
  useEffect(() => {
    if (open) detailRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [open]);
  // Ouvert par un appui, le détail se replie au premier appui hors de la zone, ou sur Échap.
  useEffect(() => {
    if (!open) return;
    const dismiss = () => {
      setOpen(false);
      setDismissed(true);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) dismiss();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);
  const symbols = details.filter((detail) => detail.symbol !== null);
  if (symbols.length === 0) return null;
  const summary = details.map((detail) => detail.text).join(t("stock.zoneSeparator"));
  return (
    <span
      ref={rootRef}
      className="zone-symbols"
      data-testid="stock-entry-zones"
      data-open={open}
      data-dismissed={dismissed}
      onMouseLeave={() => setDismissed(false)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDismissed(false);
      }}
    >
      <button
        type="button"
        className="zone-symbols__button"
        aria-expanded={open}
        aria-controls={detailId}
        aria-label={t("stock.zonesLabel", { who, summary })}
        data-testid="stock-entry-zones-toggle"
        onClick={() => {
          if (open) close();
          else {
            setOpen(true);
            setDismissed(false);
          }
        }}
      >
        {symbols.map((detail) => (
          <span key={detail.key} className="zone-symbols__symbol" data-testid="stock-entry-zone-symbol" data-zone={detail.key}>
            <ZoneIcon symbol={detail.symbol} size={20} />
          </span>
        ))}
      </button>
      <ul ref={detailRef} id={detailId} className="zone-symbols__detail" data-testid="stock-entry-zones-detail">
        {details.map((detail) => (
          <li key={detail.key} className="zone-symbols__item" data-testid="stock-entry-zone-detail">
            {detail.symbol === null && <span className="zone-symbols__spacer" aria-hidden="true" />}
            <ZoneIcon symbol={detail.symbol} size={16} />
            {detail.loans && onShowLoans ? (
              <button
                type="button"
                className="btn-text zone-symbols__link"
                data-testid="stock-entry-zone-loans-link"
                onClick={(event) => {
                  event.stopPropagation();
                  close();
                  onShowLoans();
                }}
              >
                {detail.text}
              </button>
            ) : detail.inventoryKey && onShowInventory ? (
              <button
                type="button"
                className="btn-text zone-symbols__link"
                data-testid="stock-entry-zone-link"
                onClick={(event) => {
                  event.stopPropagation();
                  close();
                  onShowInventory(detail.inventoryKey!);
                }}
              >
                {detail.text}
              </button>
            ) : (
              <span>{detail.text}</span>
            )}
          </li>
        ))}
      </ul>
    </span>
  );
}

/** Le pictogramme d'une zone : celui du rangement, du deck ou des prêts. */
function ZoneIcon({ symbol, size }: { symbol: ZoneDetail["symbol"]; size: number }) {
  if (symbol === null) return null;
  if (symbol.type === "inventory") return <InventorySymbol icon={symbol.icon} color={symbol.color} size={size} />;
  return symbol.type === "loans" ? <LoansSymbol size={size} /> : <DeckSymbol size={size} />;
}
