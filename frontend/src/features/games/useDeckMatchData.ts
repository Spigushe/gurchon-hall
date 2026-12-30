import { useCallback } from "react";
import { useLiveQuery } from "../../offline/react";
import {
  readAllDeckVersions,
  useLocalDeckCardsByDeck,
  useVtesOffline,
} from "../../offline/vtes";
import { useImportCardIndex } from "../decks/vdb/useImportCardIndex";
import type { DeckMatchInput } from "./gameLinkDeck";

/** Lignes, versions et catalogue du rapprochement (P5) ; `undefined` tant que tout n'est pas lu. */
export function useDeckMatchData(): Pick<DeckMatchInput, "cardsByDeck" | "versions" | "index"> | undefined {
  const { db } = useVtesOffline();
  const readVersions = useCallback(() => readAllDeckVersions(db), [db]);
  const versions = useLiveQuery(readVersions);
  const cardsByDeck = useLocalDeckCardsByDeck();
  const { index } = useImportCardIndex();
  if (!versions || !cardsByDeck || !index) return undefined;
  return { cardsByDeck, versions, index };
}
