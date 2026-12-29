import { describe, expect, it } from "vitest";
import { borrowedSentence, type BorrowedOption, allocateBorrows } from "../../../../../src/features/loans/borrowedPick";
import { plusDecision } from "../../../../../src/features/decks/deckTablesModel";
import { planBorrowOne } from "../../../../../src/features/decks/stockServe/replaceOne";
import { servedCount, summaryLines, takeCardHint } from "../../../../../src/features/decks/stockServe/stockServeLabels";
import { planStockServe } from "../../../../../src/features/decks/stockServe/stockServePlan";
import {
  borrowedChoiceKey,
  borrowedSourcesOf,
  choiceKey,
  hasFreeCopies,
  takeAllUnsorted,
} from "../../../../../src/features/decks/stockServe/stockServeSources";
import type {
  BorrowedStockSource,
  StockNeed,
  StockSnapshot,
  StockSource,
} from "../../../../../src/features/decks/stockServe/stockServeTypes";
import { splitCopies } from "../../../../../src/features/decks/useAddDeckCard";
import { changeDetail } from "../../../../../src/features/decks/vdb/deckRefreshModel";
import { importEffectText } from "../../../../../src/features/decks/vdb/importSheetModel";

/** v2.5.1, D24 : les cartes empruntées dans le plan du service, le picker, le `+` et les phrases. */

const UNSORTED = "id:1" as const;

const lent = (loan: string, languageCode: string, cardSetId: number, available: number, lender = "Paul"): BorrowedStockSource => ({
  cardId: 5,
  languageCode,
  cardSetId,
  loan: loan as BorrowedStockSource["loan"],
  lender,
  available,
});

const free: StockSource = {
  cardId: 5,
  languageCode: "EN",
  cardSetId: 9,
  inventoryKey: UNSORTED,
  inventoryName: "Non rangé",
  inventoryRank: 0,
  available: 1,
};

const snapshot = (borrowed: BorrowedStockSource[], sources: StockSource[] = [free]): StockSnapshot => ({
  unsorted: { key: UNSORTED, name: "Non rangé" },
  sources,
  borrowed,
  releasedOn: new Map(),
});

/** Une ligne neuve d'import : deux exemplaires en proxy. */
const need: StockNeed = {
  cardId: 5,
  label: "Carte 5",
  languageCode: "EN",
  lines: [{ languageCode: "EN", cardSetId: 9, quantity: 2, proxyQuantity: 2, convertible: 2, before: null }],
  released: [],
};

const key = { cardId: 5, languageCode: "EN", cardSetId: 9 };

describe("plan du service avec des cartes empruntées", () => {
  it("écrit la ligne en proxy, ne prend que le libre et nomme l'emprunt", () => {
    const source = lent("id:4", "EN", 9, 1);
    const plan = planStockServe({
      needs: [need],
      snapshot: snapshot([source]),
      choices: { [choiceKey(free)]: 1, [borrowedChoiceKey(source)]: 1 },
      otherProxies: 0,
    });
    expect(plan.saved).toEqual([{ ...key, quantity: 2, proxyQuantity: 2 }]);
    expect(plan.takes).toEqual([{ ...key, quantity: 2, proxyQuantity: 1 }]);
    expect(plan.borrows).toEqual([{ ...key, loan: "id:4", quantity: 1 }]);
    expect(plan.summary).toEqual({ taken: 1, moved: [], borrowed: [{ lender: "Paul", count: 1 }], remaining: 0 });
    expect(servedCount(plan.summary)).toBe(2);
  });

  it("borne les libres d'abord : l'emprunt ne reçoit que la place qui reste", () => {
    const source = lent("id:4", "EN", 9, 2);
    const plan = planStockServe({
      needs: [need],
      snapshot: snapshot([source]),
      choices: { [choiceKey(free)]: 1, [borrowedChoiceKey(source)]: 2 },
      otherProxies: 0,
    });
    expect(plan.borrows).toEqual([{ ...key, loan: "id:4", quantity: 1 }]);
  });

  it("une autre impression fait passer les proxies à la sienne (C38)", () => {
    const source = lent("id:4", "FR", 31, 1);
    const plan = planStockServe({
      needs: [need],
      snapshot: snapshot([source], []),
      choices: { [borrowedChoiceKey(source)]: 1 },
      otherProxies: 0,
    });
    expect(plan.saved).toEqual([
      { ...key, quantity: 1, proxyQuantity: 1 },
      { cardId: 5, languageCode: "FR", cardSetId: 31, quantity: 1, proxyQuantity: 1 },
    ]);
    expect(plan.takes).toEqual([]);
    expect(plan.borrows).toHaveLength(1);
  });

  it("« Tout prendre dans Non rangé » ne prend aucune carte empruntée, et une seule suffit à proposer le service", () => {
    const source = lent("id:1", "EN", 9, 1);
    expect(takeAllUnsorted([need], snapshot([source]))).toEqual({ [choiceKey(free)]: 1 });
    expect(hasFreeCopies([need], snapshot([source], []))).toBe(true);
    expect(hasFreeCopies([need], snapshot([], []))).toBe(false);
  });

  it("range les cartes empruntées par impression, puis garde l'emprunt le plus ancien d'abord", () => {
    const sources = [lent("id:4", "FR", 9, 1), lent("id:5", "EN", 9, 1), lent("id:6", "EN", 9, 1)];
    expect(borrowedSourcesOf(need, snapshot(sources)).map((source) => source.loan)).toEqual(["id:5", "id:6", "id:4"]);
  });

  it("« Remplacer par une carte empruntée » : un proxy déjà là se remplace sans écrire la ligne", () => {
    const line = { ...key, quantity: 2, proxyQuantity: 2, cardName: null, pending: false };
    const plan = planBorrowOne([line], lent("id:4", "EN", 9, 1), 1);
    expect(plan).toMatchObject({ saved: [], dropped: [], borrows: [{ loan: "id:4", quantity: 1 }] });
    expect(planBorrowOne([{ ...line, proxyQuantity: 0 }], lent("id:4", "EN", 9, 1), 1)).toBeNull();
  });
});

describe("`+` et picker", () => {
  const line = { languageCode: "EN", cardSetId: 9 };

  it("ne prend jamais une carte empruntée d'office (D31), mais fait choisir, même sans proxy autorisé", () => {
    expect(plusDecision(line, [{ ...line, available: 1 }], true, 1).kind).toBe("real");
    expect(plusDecision(line, [], true, 1)).toEqual({ kind: "choose", options: [] });
    expect(plusDecision(line, [], false, 1).kind).toBe("choose");
    expect(plusDecision(line, [], true, 0).kind).toBe("proxy");
  });

  it("partage les copies : possédées, puis empruntées, le reste en proxy", () => {
    expect(splitCopies({ copies: 3, owned: 1, lent: 1, lendable: 1, proxyAllowed: true })).toEqual({ possessed: 1, borrowed: 1, proxies: 1 });
    expect(splitCopies({ copies: 2, owned: 2, lent: 1, lendable: 1, proxyAllowed: true })).toEqual({ possessed: 2, borrowed: 0, proxies: 0 });
    expect(splitCopies({ copies: 2, owned: 0, lent: 5, lendable: 1, proxyAllowed: false })).toEqual({ possessed: 1, borrowed: 1, proxies: 0 });
  });

  it("répartit sur les emprunts, le plus ancien d'abord", () => {
    const options: BorrowedOption[] = ["id:4", "id:5"].map((loan, index) => ({
      ...key,
      loan: loan as BorrowedOption["loan"],
      quantity: 1,
      playerKey: "id:2",
      lentOn: "2026-12-01",
      lender: index === 0 ? "Paul" : "Marie",
    }));
    expect(allocateBorrows(options, 2)).toEqual({
      borrows: [
        { ...key, loan: "id:4", quantity: 1 },
        { ...key, loan: "id:5", quantity: 1 },
      ],
      lenders: [
        { lender: "Paul", count: 1 },
        { lender: "Marie", count: 1 },
      ],
    });
  });
});

describe("phrases (C45)", () => {
  it("le résumé d'une et de deux cartes empruntées", () => {
    expect(borrowedSentence([{ lender: "Paul", count: 1 }])).toBe(
      "1 carte empruntée à Paul entre dans le deck à la place d'un proxy : elle reste dans « Mes prêts » jusqu'à son retour.",
    );
    expect(borrowedSentence([{ lender: "Paul", count: 1 }, { lender: "Marie", count: 1 }])).toBe(
      "2 cartes empruntées (1 à Marie, 1 à Paul) entrent dans le deck à la place de proxies : elles restent dans « Mes prêts » jusqu'à leur retour.",
    );
    // D35 : les exemplaires d'un même prêteur s'additionnent, du plus grand nombre au plus petit.
    expect(borrowedSentence([{ lender: "Marie", count: 1 }, { lender: "Paul", count: 1 }, { lender: "Paul", count: 1 }])).toContain(
      "3 cartes empruntées (2 à Paul, 1 à Marie) entrent",
    );
    expect(borrowedSentence([{ lender: "Paul", count: 1 }, { lender: "Paul", count: 1 }])).toContain("2 cartes empruntées à Paul entrent");
    const lines = summaryLines({ taken: 0, moved: [], borrowed: [{ lender: "Paul", count: 1 }], remaining: 0 }, "Non rangé");
    expect(lines).toEqual([borrowedSentence([{ lender: "Paul", count: 1 }]), "Plus aucun proxy à remplacer."]);
    expect(takeCardHint(0, 1)).toBe("1 carte empruntée sans deck : elle remplace des proxies de cette carte, sans retirer la ligne");
  });

  it("l'import et la mise à jour comptent la carte empruntée comme réelle", () => {
    const plan = { summary: { proxies: 3 } } as Parameters<typeof importEffectText>[0];
    expect(importEffectText(plan, { taken: 2, borrowed: [{ lender: "Paul", count: 1 }] })).toContain(
      "3 cartes : 2 prises à la collection, 1 empruntée, 0 en proxy. Aucun proxy ne reste",
    );
    const change = { kind: "increased", before: 1, after: 3, cardId: 5, label: "Carte 5" } as Parameters<typeof changeDetail>[0];
    expect(changeDetail(change, 0, 1)).toBe("1 → 3, 1 empruntée, 1 proxy ajouté");
  });
});
