import { describe, expect, it } from "vitest";
import {
  addLine,
  blankDraft,
  draftOf,
  draftProblems,
  knownPlayer,
  lineIdentity,
  sameLines,
  toLineInputs,
  type DraftLine,
  type LoanDraft,
} from "../../../../src/features/loans/loanFormModel";
import {
  lendableFromDeck,
  lendableFromInventory,
  matching,
  ownOutstandingOf,
  remaining,
} from "../../../../src/features/loans/lendableModel";
import { patchOf } from "../../../../src/features/loans/useLoanSubmit";
import { writeLineOf } from "../../../../src/offline/vtes";
import { returnLinesOf, returnProblems } from "../../../../src/features/loans/loanReturnModel";
import type { LocalDeckCard, LocalLoan, LocalLoanLine, LocalPlayer, LocalStockLine } from "../../../../src/offline/vtes";

const TODAY = "2026-12-21";

const line = (over: Partial<DraftLine> = {}): DraftLine => ({
  uid: "l1",
  cardId: 1,
  cardName: "Élan vital",
  languageCode: "FR",
  cardSetId: 9,
  quantity: 1,
  source: { kind: "inventory", key: "id:1" },
  returns: [],
  ...over,
});

const player = (over: Partial<LocalPlayer> & Pick<LocalPlayer, "key" | "name">): LocalPlayer => ({
  id: null,
  clientRef: null,
  aliases: [],
  pending: false,
  isMe: false,
  gameCount: 0,
  loanCount: 0,
  ...over,
});

const PLAYERS = [player({ key: "id:1", name: "Moi", isMe: true }), player({ key: "id:7", name: "Léa" })];

const draft = (over: Partial<LoanDraft> = {}): LoanDraft => ({
  ...blankDraft("out", TODAY),
  personName: "Léa",
  lines: [line()],
  ...over,
});

describe("brouillon d'un prêt", () => {
  it("naît au jour même, sans personne ni ligne", () => {
    expect(blankDraft("in", TODAY)).toEqual({
      direction: "in",
      personKey: null,
      personName: "",
      lentOn: TODAY,
      dueOn: "",
      notes: "",
      lines: [],
    });
  });

  it("fait la somme d'une même impression de la même source, et garde deux sources séparées (C3)", () => {
    const merged = addLine([line({ quantity: 1 })], line({ uid: "l2", quantity: 2 }));
    expect(merged).toHaveLength(1);
    expect(merged[0].quantity).toBe(3);
    const other = addLine(merged, line({ uid: "l3", source: { kind: "deck", key: "id:4" } }));
    expect(other).toHaveLength(2);
    expect(lineIdentity(line())).not.toBe(lineIdentity(line({ source: null })));
  });

  it("traduit les lignes : source par rangement ou deck, retours non nuls seulement", () => {
    expect(
      toLineInputs([
        line({ returns: [{ returnedOn: "2026-12-10", quantity: 1 }, { returnedOn: "2026-12-11", quantity: 0 }] }),
        line({ uid: "l2", cardId: 2, source: { kind: "deck", key: "id:4" } }),
        line({ uid: "l3", cardId: 3, source: null }),
      ]),
    ).toEqual([
      { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1, inventory: "id:1", returns: [{ returnedOn: "2026-12-10", quantity: 1 }] },
      { cardId: 2, languageCode: "FR", cardSetId: 9, quantity: 1, deck: "id:4" },
      { cardId: 3, languageCode: "FR", cardSetId: 9, quantity: 1 },
    ]);
  });

  it("compare deux listes de lignes par ce qu'elles écrivent", () => {
    expect(sameLines([line()], [line({ uid: "autre" })])).toBe(true);
    expect(sameLines([line()], [line({ quantity: 2 })])).toBe(false);
  });

  it("reconnaît une personne du carnet par son nom, hors « Moi », accents ignorés", () => {
    expect(knownPlayer(PLAYERS, " léa ")?.key).toBe("id:7");
    expect(knownPlayer(PLAYERS, "moi")).toBeUndefined();
    expect(knownPlayer(PLAYERS, "")).toBeUndefined();
  });
});

describe("ce qui empêche d'enregistrer", () => {
  it("accepte un brouillon complet", () => {
    expect(draftProblems(draft(), PLAYERS)).toEqual([]);
  });

  it("demande la personne, une ligne et le jour", () => {
    expect(draftProblems(draft({ personName: "", lines: [], lentOn: "" }), PLAYERS)).toEqual([
      "Choisissez la personne, ou saisissez son nom.",
      "Indiquez le jour du prêt.",
      "Ajoutez au moins une carte.",
    ]);
  });

  it("refuse un prêt à soi-même (C13) et un retour prévu avant le prêt", () => {
    expect(draftProblems(draft({ personName: "Moi" }), PLAYERS)).toEqual(["Un prêt se fait avec une autre personne que vous."]);
    expect(draftProblems(draft({ dueOn: "2026-12-01" }), PLAYERS)).toEqual(["Le retour prévu précède le jour du prêt."]);
  });

  it("juge les retours d'une ligne : plus que prêtés, même jour, avant le prêt", () => {
    expect(draftProblems(draft({ lines: [line({ quantity: 1, returns: [{ returnedOn: TODAY, quantity: 2 }] })] }), PLAYERS)).toEqual([
      "Élan vital : plus d'exemplaires rendus que prêtés.",
    ]);
    expect(
      draftProblems(
        draft({
          lines: [line({ quantity: 3, returns: [{ returnedOn: TODAY, quantity: 1 }, { returnedOn: TODAY, quantity: 1 }] })],
        }),
        PLAYERS,
      ),
    ).toEqual(["Élan vital : deux retours le même jour, regroupez-les."]);
    expect(draftProblems(draft({ lines: [line({ quantity: 2, returns: [{ returnedOn: "2026-12-01", quantity: 1 }] })] }), PLAYERS)).toEqual([
      "Élan vital : un retour est daté avant le jour du prêt.",
    ]);
  });

  it("refuse une quantité qui n'est pas un entier d'au moins 1", () => {
    expect(draftProblems(draft({ lines: [line({ quantity: 0 })] }), PLAYERS)).toEqual([
      "Élan vital : le nombre d'exemplaires est un entier, 1 ou plus.",
    ]);
  });
});

const loanLine = (over: Partial<LocalLoanLine> = {}): LocalLoanLine => ({
  cardId: 1,
  languageCode: "FR",
  cardSetId: 9,
  cardName: "Élan vital",
  category: "library",
  quantity: 3,
  returns: [{ returnedOn: "2026-12-05", quantity: 1 }],
  returnedQuantity: 1,
  outstanding: 2,
  closedOn: null,
  inventoryKey: "id:1",
  deckKey: null,
  ...over,
});

const aLoan = (lines: LocalLoanLine[] = [loanLine()]): LocalLoan =>
  ({
    key: "id:3",
    id: 3,
    clientRef: null,
    aliases: [],
    pending: false,
    direction: "out",
    playerKey: "id:7",
    lentOn: "2026-12-01",
    dueOn: "2026-12-20",
    notes: "à rendre",
    lines,
    outstanding: 2,
    running: true,
    returnedOn: null,
  }) as LocalLoan;

describe("modifier un prêt", () => {
  it("rebâtit le brouillon d'un prêt : sources et retours compris", () => {
    const rebuilt = draftOf(aLoan([loanLine(), loanLine({ cardId: 2, inventoryKey: null, deckKey: "id:4", returns: [], returnedQuantity: 0 })]), "Léa");
    expect(rebuilt).toMatchObject({ direction: "out", personKey: "id:7", personName: "Léa", dueOn: "2026-12-20", notes: "à rendre" });
    expect(rebuilt.lines[0]).toMatchObject({ source: { kind: "inventory", key: "id:1" }, returns: [{ returnedOn: "2026-12-05", quantity: 1 }] });
    expect(rebuilt.lines[1].source).toEqual({ kind: "deck", key: "id:4" });
  });

  it("n'écrit que ce qui change", () => {
    const loan = aLoan();
    const same = draftOf(loan, "Léa");
    expect(patchOf(loan, same, undefined)).toEqual({});
    expect(patchOf(loan, { ...same, dueOn: "", notes: " " }, "id:8")).toEqual({ player: "id:8", dueOn: null, notes: null });
    const corrected = { ...same, lines: [{ ...same.lines[0], returns: [{ returnedOn: "2026-12-06", quantity: 1 }] }] };
    // D37 : les lignes partent avec la base, le prêt d'où le brouillon est parti.
    expect(patchOf(loan, corrected, undefined).baseLines).toEqual(loan.lines.map(writeLineOf));
    expect(patchOf(loan, corrected, undefined).lines).toEqual([
      { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 3, inventory: "id:1", returns: [{ returnedOn: "2026-12-06", quantity: 1 }] },
    ]);
  });
});

describe("ce qu'une source peut prêter (D4, D13)", () => {
  const stockLine = (zones: LocalStockLine["zones"]): LocalStockLine =>
    ({ key: "1|FR|9", cardId: 1, languageCode: "FR", cardSetId: 9, cardName: "Élan vital", category: "library", owned: 3, borrowed: 0, zones, pending: false }) as LocalStockLine;

  it("lit les libres d'un rangement, jamais ce qui est prêté ni joué", () => {
    const zones = [
      { kind: "inventory", inventoryKey: "id:1", owned: 3, count: 1, notes: null, pending: false },
      { kind: "loans", takesFrom: null, count: 1, lent: 1, borrowed: 0 },
    ] as LocalStockLine["zones"];
    expect(lendableFromInventory([stockLine(zones)], "id:1")).toEqual([
      { cardId: 1, cardName: "Élan vital", languageCode: "FR", cardSetId: 9, available: 1 },
    ]);
    expect(lendableFromInventory([stockLine(zones)], "id:2")).toEqual([]);
    const none = [{ kind: "inventory", inventoryKey: "id:1", owned: 3, count: 0, notes: null, pending: false }] as LocalStockLine["zones"];
    expect(lendableFromInventory([stockLine(none)], "id:1")).toEqual([]);
  });

  it("lit les réels d'un deck qui ne sont pas déjà prêtés", () => {
    const card = (over: Partial<LocalDeckCard>): LocalDeckCard => ({
      cardId: 1,
      languageCode: "FR",
      cardSetId: 9,
      quantity: 3,
      proxyQuantity: 1,
      cardName: "Élan vital",
      pending: false,
      ...over,
    });
    expect(lendableFromDeck([card({}), card({ cardId: 2, lentQuantity: 2 }), card({ cardId: 3, quantity: 1, proxyQuantity: 1 })]).map((item) => [item.cardId, item.available])).toEqual([[1, 2]]);
  });

  it("déduit les lignes du brouillon et rend ce que le prêt édité tient déjà", () => {
    const entry = { cardId: 1, cardName: "Élan vital", languageCode: "FR", cardSetId: 9, available: 2 };
    const source = { kind: "inventory", key: "id:1" } as const;
    expect(remaining(entry, source, [line({ quantity: 1 })], new Map())).toBe(1);
    expect(remaining(entry, source, [line({ quantity: 5 })], new Map())).toBe(0);
    const own = ownOutstandingOf(aLoan());
    expect(remaining(entry, source, [line({ quantity: 1 })], own)).toBe(3);
    expect(own.get(lineIdentity(line()))).toBe(2);
  });

  it("filtre par nom, casse et accents ignorés", () => {
    const entries = [
      { cardId: 1, cardName: "Élan vital", languageCode: "FR", cardSetId: 9, available: 1 },
      { cardId: 2, cardName: "Œuvre", languageCode: "FR", cardSetId: 9, available: 1 },
    ];
    expect(matching(entries, "elan").map((item) => item.cardId)).toEqual([1]);
    expect(matching(entries, " ").length).toBe(2);
  });
});

describe("rendre un prêt (D6)", () => {
  it("désigne chaque ligne rendue par son impression et sa source, sans les lignes à zéro", () => {
    const loan = aLoan([loanLine(), loanLine({ cardId: 2, inventoryKey: null, deckKey: "id:4" })]);
    const counts = new Map([
      ["1|FR|9|id:1", 2],
      ["2|FR|9|id:4", 0],
    ]);
    expect(returnLinesOf(loan, counts)).toEqual([{ cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 2, inventory: "id:1" }]);
    expect(returnLinesOf(loan, new Map([["2|FR|9|id:4", 1]]))).toEqual([
      { cardId: 2, languageCode: "FR", cardSetId: 9, quantity: 1, deck: "id:4" },
    ]);
  });

  it("refuse un retour sans jour, avant le prêt, ou sans carte", () => {
    const loan = aLoan();
    expect(returnProblems(loan, TODAY, 1)).toEqual([]);
    expect(returnProblems(loan, "", 1)).toEqual(["Indiquez le jour du retour."]);
    expect(returnProblems(loan, "2026-11-30", 0)).toEqual(["Le retour précède le jour du prêt.", "Choisissez au moins une carte à rendre."]);
  });
});
