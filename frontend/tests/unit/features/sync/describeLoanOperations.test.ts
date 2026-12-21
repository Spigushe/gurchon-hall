import { describe, expect, it } from "vitest";
import {
  describeOperation,
  loanLabel,
  queuedLoanLabel,
  unknownLoanLabel,
  type DescribeContext,
} from "../../../../src/features/sync/describeOperation";
import * as ops from "../../../../src/offline/vtes/operations";

/** Lot 14b, C1 : les libellés de l'écran Synchronisation pour les quatre opérations de prêt. */

const ctx: DescribeContext = {
  card: (id) => `carte ${id}`,
  set: (id) => `ext. ${id}`,
  deck: () => "deck « Banu »",
  player: () => "joueur « Marc »",
  venue: () => "lieu",
  tournament: () => "tournoi",
  game: () => "partie",
  inventory: () => "rangement",
  loan: () => "prêt du 17/12, joueur « Marc »",
};

const clock: ops.OperationClock = { newId: () => "id", now: () => "2026-12-17T20:00:00.000+01:00" };
const line = { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 2 };

describe("libellés des opérations de prêt", () => {
  it("loan.create : prêt ou emprunt, la date, la personne et les exemplaires", () => {
    const out = describeOperation(
      ops.loanCreate(clock, "r", { direction: "out", player: "id:2", lentOn: "2026-12-17", lines: [line] }),
      ctx,
    );
    expect(out).toContain("Prêt");
    expect(out).toContain("17/12");
    expect(out).toContain("joueur « Marc »");
    expect(out).toContain("2 exemplaires");
    const incoming = describeOperation(
      ops.loanCreate(clock, "r", { direction: "in", player: "id:2", lentOn: "2026-12-17", lines: [line] }),
      ctx,
    );
    expect(incoming).toContain("Emprunt");
  });

  it("loan.return, loan.delete : le prêt désigné par le contexte", () => {
    const ret = describeOperation(ops.loanReturn(clock, "id:4", { returnedOn: "2026-12-20", lines: [line] }), ctx);
    expect(ret).toContain("Prêt du 17/12, joueur « Marc »");
    expect(ret).toContain("20/12");
    expect(ret).toContain("2 exemplaires");
    expect(describeOperation(ops.loanDelete(clock, "id:4"), ctx)).toContain("Suppression du prêt du 17/12, joueur « Marc »");
  });

  it("loan.update : chaque changement, dans un ordre stable, ou « modification » sans champ connu", () => {
    const full = describeOperation(
      ops.loanUpdate(clock, "id:4", {
        player: "id:3",
        lentOn: "2026-12-01",
        dueOn: "2026-12-30",
        lines: [line],
        notes: "x",
      }),
      ctx,
    );
    const order = ["personne", "date du prêt", "date de retour prévue", "cartes et retours", "notes"].map((word) =>
      full.indexOf(word),
    );
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(describeOperation(ops.loanUpdate(clock, "id:4", {}), ctx)).toContain("modification");
  });
});

describe("libellés d'un prêt cité par une opération", () => {
  it("un prêt connu, avec ou sans personne retrouvée", () => {
    expect(loanLabel({ direction: "out", lentOn: "2026-12-17" }, "Marc")).toBe("prêt du 17/12, joueur « Marc »");
    expect(loanLabel({ direction: "in", lentOn: "2026-12-17" })).toBe("emprunt du 17/12");
  });
  it("un prêt encore en file", () => {
    expect(queuedLoanLabel({ direction: "out", lent_on: "2026-12-17" }, "joueur « Julie »")).toBe(
      "prêt du 17/12, joueur « Julie »",
    );
    expect(queuedLoanLabel({ direction: "in", lent_on: "2026-12-17" }, "joueur « Julie »")).toContain("emprunt");
  });
  it("un prêt inconnu : son numéro, ou une phrase sans numéro", () => {
    expect(unknownLoanLabel({ loan_id: 9 })).toBe("prêt n° 9");
    expect(unknownLoanLabel({ client_ref: "r" })).toContain("introuvable");
  });
});
