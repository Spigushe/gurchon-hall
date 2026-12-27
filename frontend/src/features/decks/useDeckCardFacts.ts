import { useCallback, useMemo } from "react";
import { useLiveQuery } from "../../offline/react";
import { useVtesOffline } from "../../offline/vtes";
import type { DeckCardFacts } from "./deckTablesModel";

/**
 * Faits des cartes données (`cards` et `cardDetails`), lus dans le miroir
 * local pour les seules cartes d'un ou de plusieurs decks (plan du lot
 * Affichage des decks, A1) : quelques dizaines de lignes par `anyOf`, plutôt
 * que les 4 000 cartes du catalogue en mémoire de Chercher.
 *
 * `undefined` tant que la première lecture n'a pas abouti. Une carte absente
 * de `cards` n'est pas dans la table rendue ; une carte sans détails (miroir
 * incomplet) y est, avec `details: null`. Comme `useCardCategoriesById`, la
 * liste d'identifiants est réduite à une clé stable avant `useLiveQuery`, pour
 * qu'un tableau recréé à chaque rendu ne réabonne pas la lecture.
 *
 * Quand la clé change (les lignes d'un deck arrivent, une carte entre), `useLiveQuery`
 * garde l'ancien résultat jusqu'à la nouvelle lecture : le résultat porte donc sa clé, et
 * la lecture d'une autre liste n'est pas rendue pour celle-ci (`undefined`). Sans cela, la
 * liste vide d'avant l'arrivée des lignes rendait tout « Hors catalogue local » un instant,
 * puis les détails ouverts étaient remontés et perdaient leur état.
 */
export function useDeckCardFacts(cardIds: readonly number[]): Map<number, DeckCardFacts> | undefined {
  const { db } = useVtesOffline();
  const key = useMemo(
    () =>
      Array.from(new Set(cardIds))
        .sort((a, b) => a - b)
        .join(","),
    [cardIds],
  );
  const querier = useCallback(async (): Promise<{ key: string; facts: Map<number, DeckCardFacts> }> => {
    const facts = new Map<number, DeckCardFacts>();
    if (key === "") return { key, facts };
    const ids = key.split(",").map(Number);
    return db.transaction("r", db.cards, db.cardDetails, async () => {
      const [cards, details] = await Promise.all([
        db.cards.where("id").anyOf(ids).toArray(),
        db.cardDetails.bulkGet(ids),
      ]);
      const detailsById = new Map(details.flatMap((row) => (row ? [[row.id, row] as const] : [])));
      for (const card of cards) facts.set(card.id, { card, details: detailsById.get(card.id) ?? null });
      return { key, facts };
    });
  }, [db, key]);
  const read = useLiveQuery(querier);
  return read?.key === key ? read.facts : undefined;
}
