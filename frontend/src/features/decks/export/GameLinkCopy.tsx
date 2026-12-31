import { useEffect, useRef } from "react";
import { CopyIcon } from "@phosphor-icons/react";
import { ActionMenuItem } from "../../../components/ActionMenu";
import type { LocalDeck, LocalDeckCard } from "../../../offline/vtes";
import { useImportCardIndex } from "../vdb/useImportCardIndex";
import { gameDeckLink } from "./gameDeckLink";
import type { GameLinkResult } from "./useGameLinkCopy";
import { t } from "../../../i18n/translate";

/** Pourquoi l'action est grisée. */
function unavailableReason(deck: LocalDeck, lines: readonly LocalDeckCard[] | undefined): string {
  if (deck.id === null) return t("decks.linkAfterSync");
  if (lines?.length === 0) return t("decks.linkDeckEmpty");
  return t("decks.linkCatalogIncomplete");
}

/** « Copier pour Master of the Night » (Lot 20, P8), dans le menu « Partager ». */
export function GameLinkItem({
  deck,
  lines,
  onCopy,
}: {
  deck: LocalDeck;
  lines: readonly LocalDeckCard[] | undefined;
  onCopy: (link: string) => void;
}) {
  const { index } = useImportCardIndex();
  const link = gameDeckLink(
    window.location.origin,
    window.location.pathname,
    deck,
    lines ?? [],
    (cardId) => index?.byId.get(cardId)?.veknId,
  );
  const loading = lines === undefined || index === null;

  return (
    <ActionMenuItem
      data-testid="deck-export-game-link"
      label={t("decks.copyForMotn")}
      description={t("decks.copyForMotnDescription")}
      icon={<CopyIcon size={16} aria-hidden="true" />}
      disabled={link === null}
      reason={link === null && !loading ? unavailableReason(deck, lines) : null}
      reasonProps={{ "data-testid": "deck-export-game-link-reason" }}
      onSelect={() => {
        if (link !== null) onCopy(link);
      }}
    />
  );
}

/** Le champ à copier à la main, sélectionné dès qu'il paraît. */
function GameLinkField({ link }: { link: string }) {
  const ref = useRef<HTMLInputElement>(null);
  // Un effet, pas `autoFocus` : il passe après le retour du focus de la feuille du menu.
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <input
      ref={ref}
      type="text"
      className="underline-field"
      aria-label={t("decks.motnLink")}
      value={link}
      readOnly
      onFocus={(event) => event.target.select()}
      data-testid="deck-export-game-link-text"
    />
  );
}

/** Ce que la copie a donné, sur la page du deck, avec le repli de `copyText`. */
export function GameLinkOutcome({ result }: { result: GameLinkResult | null }) {
  return (
    <>
      {result?.outcome === "fallback" && <GameLinkField link={result.link} />}
      {/* Toujours monté pour que l'annonce soit lue ; hors du flux tant qu'il est vide. */}
      <p className={result ? "hint" : "sr-only"} aria-live="polite" data-testid="deck-export-game-link-outcome">
        {result?.outcome === "copied" && t("decks.linkCopied")}
        {result?.outcome === "fallback" && t("decks.linkCopyManual")}
      </p>
    </>
  );
}
