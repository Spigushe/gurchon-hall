import { describe, expect, it } from "vitest";
import {
  compareRunning,
  formatDay,
  groupLoans,
  isMyName,
  lentDeckNote,
  lentQuantityOf,
  loanTitle,
  loanTotals,
  borrowedLeavingNotice,
  overdueLabel,
  personName,
  playerLoanCount,
  sourceLabel,
  totalsLabel,
} from "../../../../src/features/loans/loansModel";
import { loansLabel, playerDeleteRefusal } from "../../../../src/features/games/notebookModel";
import type { LocalInventory, LocalLoan, LocalPlayer } from "../../../../src/offline/vtes";

const TODAY = "2026-12-21";

function loan(over: Partial<LocalLoan> & Pick<LocalLoan, "key">): LocalLoan {
  return {
    id: null,
    clientRef: null,
    aliases: [],
    pending: false,
    direction: "out",
    playerKey: "id:7",
    lentOn: "2026-12-01",
    dueOn: null,
    notes: null,
    lines: [],
    outstanding: 2,
    running: true,
    returnedOn: null,
    ...over,
  } as LocalLoan;
}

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

describe("Mes prêts : l'ordre (C17)", () => {
  it("range les sortants puis les emprunts, les en cours puis les rendus", () => {
    const groups = groupLoans(
      [
        loan({ key: "id:1", direction: "in", running: true }),
        loan({ key: "id:2", direction: "out", running: false, outstanding: 0, returnedOn: "2026-12-10" }),
        loan({ key: "id:3", direction: "out", running: true }),
      ],
      TODAY,
    );
    expect(groups.map((group) => group.direction)).toEqual(["out", "in"]);
    expect(groups[0].running.map((item) => item.key)).toEqual(["id:3"]);
    expect(groups[0].returned.map((item) => item.key)).toEqual(["id:2"]);
    expect(groups[1].running.map((item) => item.key)).toEqual(["id:1"]);
  });

  it("n'a pas de groupe pour un sens sans prêt", () => {
    expect(groupLoans([loan({ key: "id:1", direction: "in" })], TODAY).map((group) => group.direction)).toEqual(["in"]);
    expect(groupLoans([], TODAY)).toEqual([]);
  });

  it("met d'abord les prêts en retard, puis par date prévue, ceux sans date à la fin", () => {
    const loans = [
      loan({ key: "id:1", dueOn: null, lentOn: "2026-12-15" }),
      loan({ key: "id:2", dueOn: "2026-12-30" }),
      loan({ key: "id:3", dueOn: "2026-12-10" }),
      loan({ key: "id:4", dueOn: "2026-12-05" }),
      loan({ key: "id:5", dueOn: "2026-12-24" }),
    ];
    expect([...loans].sort(compareRunning(TODAY)).map((item) => item.key)).toEqual(["id:4", "id:3", "id:5", "id:2", "id:1"]);
  });

  it("à date prévue égale, le plus récemment prêté d'abord", () => {
    const loans = [
      loan({ key: "id:1", dueOn: "2026-12-30", lentOn: "2026-12-01" }),
      loan({ key: "id:2", dueOn: "2026-12-30", lentOn: "2026-12-10" }),
    ];
    expect([...loans].sort(compareRunning(TODAY)).map((item) => item.key)).toEqual(["id:2", "id:1"]);
  });

  it("un prêt rendu n'est pas en retard, même daté d'avant", () => {
    const groups = groupLoans([loan({ key: "id:1", dueOn: "2026-12-05", running: false, outstanding: 0, returnedOn: "2026-12-06" })], TODAY);
    expect(groups[0].returned).toHaveLength(1);
    expect(overdueLabel({ dueOn: "2026-12-05", outstanding: 0 }, TODAY)).toBeNull();
  });

  it("classe les rendus du plus récemment rendu au plus ancien", () => {
    const [group] = groupLoans(
      [
        loan({ key: "id:1", running: false, outstanding: 0, returnedOn: "2026-12-02" }),
        loan({ key: "id:2", running: false, outstanding: 0, returnedOn: "2026-12-09" }),
      ],
      TODAY,
    );
    expect(group.returned.map((item) => item.key)).toEqual(["id:2", "id:1"]);
  });
});

describe("Mes prêts : comptes et libellés", () => {
  it("compte les prêts en cours, les retards et les exemplaires dehors", () => {
    const totals = loanTotals(
      [
        loan({ key: "id:1", outstanding: 3, dueOn: "2026-12-01" }),
        loan({ key: "id:2", direction: "in", outstanding: 4 }),
        loan({ key: "id:3", running: false, outstanding: 0 }),
      ],
      TODAY,
    );
    expect(totals).toEqual({ running: 2, overdue: 1, lent: 3, borrowed: 4 });
    expect(totalsLabel(totals)).toBe("2 en cours · 1 en retard");
    expect(totalsLabel({ running: 1, overdue: 0, lent: 1, borrowed: 0 })).toBe("1 en cours");
    expect(totalsLabel({ running: 0, overdue: 0, lent: 0, borrowed: 0 })).toBe("aucun prêt en cours");
  });

  it("dit le sens, le jour et le retard", () => {
    expect(loanTitle("out", "Léa")).toBe("Prêté à Léa");
    expect(loanTitle("in", "Léa")).toBe("Emprunté à Léa");
    expect(formatDay("2026-12-12")).toBe("12 déc. 2026");
    expect(formatDay("n'importe quoi")).toBe("n'importe quoi");
    expect(overdueLabel({ dueOn: "2026-12-12", outstanding: 1 }, TODAY)).toBe("En retard depuis le 12 déc. 2026");
    expect(overdueLabel({ dueOn: TODAY, outstanding: 1 }, TODAY)).toBeNull();
  });

  it("nomme la personne d'après le carnet ; carnet pas encore lu : un libellé neutre, jamais « Personne inconnue »", () => {
    const players = [player({ key: "id:7", name: "Léa" })];
    expect(personName(players, { playerKey: "id:7" })).toBe("Léa");
    expect(personName(players, { playerKey: "id:9" })).toBe("Personne inconnue");
    expect(personName([], { playerKey: "id:9" })).toBe("Personne inconnue");
    expect(personName(undefined, { playerKey: "id:7" })).toBe("…");
  });

  it("dit d'où part une ligne : rangement, deck, ou rien pour un emprunt", () => {
    const inventories = [{ key: "id:1", aliases: [], name: "Non rangé" } as unknown as LocalInventory];
    const decks = new Map([["id:4" as const, "Banu Princes"]]);
    expect(sourceLabel({ inventoryKey: "id:1", deckKey: null }, inventories, decks)).toBe("Non rangé");
    expect(sourceLabel({ inventoryKey: null, deckKey: "id:4" }, inventories, decks)).toBe("Deck Banu Princes");
    expect(sourceLabel({ inventoryKey: null, deckKey: null }, inventories, decks)).toBeNull();
    expect(sourceLabel({ inventoryKey: "id:99", deckKey: null }, inventories, decks)).toBe("Rangement");
  });

  it("compte les prêts d'une personne : le plus grand du serveur et de la file", () => {
    const lea = player({ key: "id:7", name: "Léa", loanCount: 1 });
    expect(playerLoanCount(lea, [loan({ key: "id:1" }), loan({ key: "id:2" }), loan({ key: "id:3", playerKey: "id:8" })])).toBe(2);
    expect(playerLoanCount(player({ key: "id:7", name: "Léa", loanCount: 3 }), [loan({ key: "id:1" })])).toBe(3);
  });

  it("reconnaît le nom de « Moi », casse et accents ignorés", () => {
    const players = [player({ key: "id:1", name: "Élodie", isMe: true }), player({ key: "id:7", name: "Léa" })];
    expect(isMyName(players, " elodie ")).toBe(true);
    expect(isMyName(players, "Léa")).toBe(false);
    expect(isMyName(players, "")).toBe(false);
  });
});

describe("decks : icône et mention des cartes prêtées (D2, D12)", () => {
  it("additionne les exemplaires prêtés des lignes d'une carte", () => {
    expect(lentQuantityOf([{ lentQuantity: 2 }, {}, { lentQuantity: 1 }])).toBe(3);
    expect(lentQuantityOf([])).toBe(0);
  });

  it("n'a de mention que si au moins une carte est prêtée", () => {
    expect(lentDeckNote({ lentCount: 1 })).toBe("avec au moins une carte prêtée");
    expect(lentDeckNote({ lentCount: 0 })).toBeNull();
  });
});

describe("Carnet : la suppression d'une personne qui a des prêts (C13)", () => {
  it("garde les messages existants sans prêt et ne refuse rien à qui n'a rien", () => {
    expect(playerDeleteRefusal("Yann B.", 0, 0)).toBeNull();
    expect(playerDeleteRefusal("Marc F.", 1)).toBe("Marc F. figure à 1 table : retirez d'abord cette personne de cette partie pour la supprimer.");
  });

  it("refuse une personne qui a un prêt, en cours ou rendu, et dit quoi faire", () => {
    expect(playerDeleteRefusal("Léa", 0, 1)).toBe("Léa a 1 prêt, en cours ou rendu : supprimez d'abord son prêt dans « Mes prêts » pour supprimer cette personne.");
    expect(playerDeleteRefusal("Léa", 0, 2)).toContain("supprimez d'abord ses prêts dans « Mes prêts »");
  });

  it("dit les deux obstacles ensemble", () => {
    expect(playerDeleteRefusal("Léa", 2, 1)).toBe(
      "Léa figure à 2 tables et a 1 prêt : retirez cette personne de ces parties, puis supprimez d'abord son prêt dans « Mes prêts », pour la supprimer.",
    );
  });

  it("étiquette l'usage", () => {
    expect(loansLabel(0)).toBe("");
    expect(loansLabel(1)).toBe("1 prêt");
    expect(loansLabel(3)).toBe("3 prêts");
  });
});

describe("borrowedLeavingNotice : l'accord", () => {
  it("au singulier, un proxy remplace la carte et elle reste jusqu'à son retour (D23, C35)", () => {
    expect(borrowedLeavingNotice(1)).toBe(
      "1 carte empruntée quitte le deck, remplacée par un proxy : elle reste dans « Mes prêts » jusqu'à son retour.",
    );
  });
  it("au pluriel, N proxies remplacent les cartes, « elles restent » et « leur retour »", () => {
    expect(borrowedLeavingNotice(2)).toBe(
      "2 cartes empruntées quittent le deck, remplacées par 2 proxies : elles restent dans « Mes prêts » jusqu'à leur retour.",
    );
  });
  it("ajoute que le deck autorise de nouveau les proxies quand l'autorisation est rendue", () => {
    expect(borrowedLeavingNotice(1, true)).toBe(
      "1 carte empruntée quitte le deck, remplacée par un proxy : elle reste dans « Mes prêts » jusqu'à son retour. Le deck autorise de nouveau les proxies.",
    );
    expect(borrowedLeavingNotice(3, true)).toMatch(/ jusqu'à leur retour\. Le deck autorise de nouveau les proxies\.$/);
  });
});
