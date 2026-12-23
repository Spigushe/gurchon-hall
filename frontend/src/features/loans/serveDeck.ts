import { readDeck, readDeckCards, type DeckKey, type VtesActions, type VtesOfflineDb } from "../../offline/vtes";
import { planDeck, type PrintingKey } from "./borrowDeckModel";

/**
 * Prépare un deck à recevoir une carte empruntée (D19, C19) : ce que le plan demande
 * d'écrire **avant** l'emprunt, par la file, dans l'ordre. Les proxies d'une autre
 * impression passent à celle de l'emprunt (`deck_card.reprint`, qui se range avant le
 * `loan.create`), ou la carte s'ajoute en proxy quand le deck les autorise. Lit les
 * lignes du deck dans la projection, file comprise, à chaque appel : deux lignes qui
 * visent le même deck se préparent l'une après l'autre.
 *
 * Le deck se lit dans la projection à l'appel, pas dans l'état de l'écran. Lève une `Error` en français quand le deck ne peut pas servir (archivé, sans assez de
 * proxies et sans autorisation) : rien n'est alors écrit pour cette ligne.
 */
export async function serveDeck(
  env: { db: VtesOfflineDb; actions: Pick<VtesActions, "reprintDeckCard" | "saveDeckCard"> },
  deckKey: DeckKey,
  card: PrintingKey,
  need: number,
): Promise<void> {
  const deck = await readDeck(env.db, deckKey);
  if (!deck) throw new Error("Ce deck n'est pas sur cet appareil.");
  const lines = await readDeckCards(env.db, deck.key);
  const plan = planDeck(lines, deck, card, need);
  if (plan === null) {
    throw new Error(
      deck.archivedAt !== null
        ? `Le deck « ${deck.name} » est archivé : il ne change plus de composition.`
        : `Le deck « ${deck.name} » n'a pas assez de proxies de cette carte, et n'en autorise pas de nouveaux.`,
    );
  }
  if (plan.kind === "reprint") {
    await env.actions.reprintDeckCard(deck.key, {
      line: plan.from,
      target: { languageCode: card.languageCode, cardSetId: card.cardSetId },
      part: "proxy",
      count: plan.count,
    });
  } else if (plan.kind === "add-proxy") {
    const same = lines.find(
      (line) => line.cardId === card.cardId && line.languageCode === card.languageCode && line.cardSetId === card.cardSetId,
    );
    await env.actions.saveDeckCard(deck.key, {
      cardId: card.cardId,
      languageCode: card.languageCode,
      cardSetId: card.cardSetId,
      quantity: (same?.quantity ?? 0) + plan.count,
      proxyQuantity: (same?.proxyQuantity ?? 0) + plan.count,
    });
  }
}
