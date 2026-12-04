import { useEffect, useId, useRef, useState } from "react";
import { DeckSymbol, InventorySymbol } from "../../components/InventorySymbol";
import type { ZoneDetail } from "./stockLinesModel";

/**
 * Zone des symboles d'une ligne de la Collection (Lot 14, D1, P3 et P4) : un
 * symbole par rangement qui contient la carte et un par deck qui en joue des
 * exemplaires réels. « Non rangé » n'a pas de symbole : une ligne qui n'est que là
 * n'affiche rien.
 *
 * Le détail (« Classeur Échanges : 2 libres », « Deck Banu Princes : 2 joués »)
 * s'ouvre au survol au bureau (CSS, `@media (hover: hover)`, aussi au focus
 * clavier) et à l'appui sur la zone au téléphone, où le survol n'existe pas. Il
 * reste dans le DOM, replié par la CSS, et le nom accessible du bouton le répète
 * pour un lecteur d'écran. L'appui fait basculer `aria-expanded`.
 */
export function ZoneSymbols({ details, who }: { details: readonly ZoneDetail[]; who: string }) {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const detailRef = useRef<HTMLUListElement>(null);
  // Au téléphone le détail s'ouvre sous les symboles, souvent en bas de liste, derrière la pilule
  // et la barre d'onglets : on le fait défiler dans la vue (marge réservée par la CSS).
  useEffect(() => {
    if (open) detailRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [open]);
  const symbols = details.filter((detail) => detail.symbol !== null);
  if (symbols.length === 0) return null;
  const summary = details.map((detail) => detail.text).join(" ; ");
  return (
    <span className="zone-symbols" data-testid="stock-entry-zones" data-open={open}>
      <button
        type="button"
        className="zone-symbols__button"
        aria-expanded={open}
        aria-controls={detailId}
        aria-label={`Où sont les exemplaires de ${who} : ${summary}`}
        data-testid="stock-entry-zones-toggle"
        onClick={() => setOpen((current) => !current)}
      >
        {symbols.map((detail) => (
          <span key={detail.key} className="zone-symbols__symbol" data-testid="stock-entry-zone-symbol" data-zone={detail.key}>
            {detail.symbol?.type === "inventory" ? (
              <InventorySymbol icon={detail.symbol.icon} color={detail.symbol.color} size={20} />
            ) : (
              <DeckSymbol size={20} />
            )}
          </span>
        ))}
      </button>
      <ul ref={detailRef} id={detailId}className="zone-symbols__detail" data-testid="stock-entry-zones-detail">
        {details.map((detail) => (
          <li key={detail.key} className="zone-symbols__item" data-testid="stock-entry-zone-detail">
            {detail.symbol?.type === "inventory" && (
              <InventorySymbol icon={detail.symbol.icon} color={detail.symbol.color} size={16} />
            )}
            {detail.symbol?.type === "deck" && <DeckSymbol size={16} />}
            {detail.symbol === null && <span className="zone-symbols__spacer" aria-hidden="true" />}
            <span>{detail.text}</span>
          </li>
        ))}
      </ul>
    </span>
  );
}
