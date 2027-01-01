import { afterEach, describe, expect, it } from "vitest";
import table from "../../../../backend/tests/fixtures/loan_merge_cases.json";
import { LoanRefusedError } from "../../../src/offline/vtes/loanChecks";
import {
  mergeKeyedLines,
  mergeLoanLines,
  staleLoanMessage,
  writeLineOf,
  type KeyedLine,
  type MergeLine,
} from "../../../src/offline/vtes/loanDeck";
import * as ops from "../../../src/offline/vtes/operations";
import { readLoans } from "../../../src/offline/vtes/reads";
import { referencesOf } from "../../../src/offline/vtes/references";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../src/offline/vtes/runtime";
import { CARD_SET_ID, createFakeServer } from "./fakeServer";
import { freshDbName, manualTimers, restoreNavigatorOnLine } from "./helpers";

/** D37 (v2.5.1) : la fusion ligne à ligne d'un `loan.update` à base, jumelle du serveur. */

const sorted = (lines: readonly MergeLine[]) =>
  [...lines]
    .map((line) => ({ ...line, returns: [...line.returns].sort() }))
    .sort((a, b) => (a.key < b.key ? -1 : 1));

type Case = {
  name: string;
  base: MergeLine[];
  target: MergeLine[];
  current: MergeLine[];
  expected: { merged?: MergeLine[]; conflicts?: string[] };
};

describe("mergeLoanLines, table commune", () => {
  const cases = table.cases as unknown as Case[];

  it("la table porte au moins M1 à M12", () => {
    expect(cases.length).toBeGreaterThanOrEqual(12);
  });

  it.each(cases)("$name", ({ base, target, current, expected }) => {
    const outcome = mergeLoanLines(base, target, current);
    if (expected.conflicts) expect(outcome).toEqual({ conflicts: expected.conflicts });
    else expect("merged" in outcome && sorted(outcome.merged)).toEqual(sorted(expected.merged!));
  });
});

describe("mergeKeyedLines, comme le service", () => {
  const line = (cardId: number, extra: Partial<KeyedLine & { lost: boolean }> = {}) => ({
    cardId,
    languageCode: "FR",
    cardSetId: CARD_SET_ID,
    quantity: 1,
    returns: [],
    inventoryKey: null,
    deckKey: null,
    ...extra,
  });

  it("une fusion sans aucune ligne refuse, en nommant les lignes de base que le prêt n'a plus", () => {
    // Le geste retire la ligne 2 ; la ligne 1, non touchée, est partie ailleurs.
    expect(mergeKeyedLines([line(1), line(2)], [line(1)], [line(2)])).toEqual({ conflicts: [line(1)] });
    expect(mergeKeyedLines([line(1), line(2)], [line(1)], [])).toEqual({ conflicts: [line(1), line(2)] });
  });

  it("les sources introuvables d'une même impression ne sont nommées qu'une fois", () => {
    const base = [line(1, { deckKey: "id:7", lost: true }), line(1, { deckKey: "id:8", lost: true })];
    expect(mergeKeyedLines(base, [line(2)], [line(2)])).toEqual({ conflicts: [base[1]] });
  });
});

describe("le refus de D37", () => {
  const tail = " Rien n'est écrit : relisez le prêt dans « Mes prêts » et refaites la modification.";
  const head =
    "Ce prêt a changé depuis que cette modification a été préparée, par exemple par un retour saisi sur un autre appareil. ";

  it("au singulier et au pluriel, sur une seule ligne", () => {
    expect(staleLoanMessage(["A (EN · Third), sans deck"])).toBe(
      `${head}Ligne qui a changé : A (EN · Third), sans deck.${tail}`,
    );
    expect(staleLoanMessage(["A, Non rangé", "B, sans deck"])).toBe(
      `${head}Lignes qui ont changé : A, Non rangé ; B, sans deck.${tail}`,
    );
  });
});

describe("base_lines dans la file", () => {
  const runtimes: VtesOfflineRuntime[] = [];

  afterEach(async () => {
    for (const runtime of runtimes.splice(0)) {
      runtime.stop();
      await runtime.engine.whenIdle();
      runtime.dispose();
    }
    restoreNavigatorOnLine();
  });

  const impression = { cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID };

  async function boot(direction: "in" | "out") {
    const server = createFakeServer();
    server.state.players.push({ id: 2, name: "Marc", is_me: false });
    server.state.loans.push({
      id: 4,
      direction,
      player_id: 2,
      lent_on: "2026-12-10",
      due_on: null,
      notes: null,
      lines: [1, 2].map((cardId) => ({
        card_id: cardId,
        language_code: "FR",
        card_set_id: CARD_SET_ID,
        quantity: 2,
        inventory_id: direction === "out" ? 1 : null,
        deck_id: null,
        returned_quantity: 0,
        returns: [],
        card: { id: cardId, vekn_id: cardId, name: `Carte ${cardId}`, category: "library" },
      })),
      created_at: "2026-12-10T10:00:00Z",
      updated_at: "2026-12-10T10:00:00Z",
    });
    for (const cardId of [1, 2]) {
      server.state.stock.set(`${cardId}|FR|${CARD_SET_ID}`, {
        card_id: cardId,
        language_code: "FR",
        card_set_id: CARD_SET_ID,
        quantity_owned: 5,
        notes: null,
      });
    }
    const state = { online: true };
    const clock = manualTimers();
    const runtime = createVtesOffline({
      client: server.client,
      dbName: freshDbName("merge"),
      autoRefresh: false,
      engine: { isOnline: () => state.online, lockName: null, timers: clock.timers, backoff: { jitter: 0 } },
    });
    runtimes.push(runtime);
    await runtime.refresh();
    state.online = false;
    const [origin] = await readLoans(runtime.db);
    return { server, runtime, origin, state };
  }

  const linesSent = async (runtime: VtesOfflineRuntime) =>
    (await runtime.outbox.list()).map((entry) => (entry.operation as unknown as { data: Record<string, unknown> }).data);

  it.each(["in", "out"] as const)(
    "prêt %s : la base d'origine part telle quelle, le retour d'une autre ligne reste à l'écran",
    async (direction) => {
      const { runtime, origin } = await boot(direction);
      const base = origin.lines.map(writeLineOf);
      await runtime.actions.returnLoan(origin.key, {
        returnedOn: "2026-12-20",
        lines: [{ ...impression, cardId: 2, quantity: 1 }],
      });

      await runtime.actions.updateLoan(origin.key, {
        lines: [{ ...base[0], quantity: 3 }, base[1]],
        baseLines: base,
      });

      const [, update] = await linesSent(runtime);
      expect(update.base_lines).toMatchObject([{ quantity: 2 }, { quantity: 2 }]);
      expect(update.lines).toMatchObject([{ quantity: 3 }, { quantity: 2 }]);
      const [loan] = await readLoans(runtime.db);
      expect(loan.lines.map((line) => [line.quantity, line.returnedQuantity])).toEqual([
        [3, 0],
        [2, 1],
      ]);
    },
  );

  it.each([
    ["in", "sans deck"],
    ["out", "Non rangé"],
  ] as const)("prêt %s : une ligne touchée qui a changé refuse avant la file (%s)", async (direction, source) => {
    const { runtime, origin } = await boot(direction);
    const base = origin.lines.map(writeLineOf);
    await runtime.actions.returnLoan(origin.key, { returnedOn: "2026-12-20", lines: [{ ...impression, quantity: 1 }] });
    const patch = { lines: [{ ...base[0], quantity: 3 }, base[1]], baseLines: base, notes: "x" };

    const refusal = await runtime.actions.updateLoan(origin.key, patch).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(LoanRefusedError);
    expect((refusal as LoanRefusedError).reasons).toEqual([
      staleLoanMessage([`Carte 1 (FR · TEST), ${source}`]),
    ]);
    await expect(runtime.actions.checkLoanBase(origin.key, patch)).rejects.toThrow(LoanRefusedError);
    expect(await linesSent(runtime)).toHaveLength(1);
  });

  it("sans base fournie, la base est le prêt projeté ; sans lignes, aucune base", async () => {
    const { runtime, origin } = await boot("in");
    await runtime.actions.updateLoan(origin.key, { lines: [{ ...impression, quantity: 4 }] });
    await runtime.actions.updateLoan(origin.key, { notes: "x", baseLines: [{ ...impression, quantity: 1 }] });

    const [first, second] = await linesSent(runtime);
    expect(first.base_lines).toMatchObject([{ card_id: 1 }, { card_id: 2 }]);
    expect(second).toEqual({ notes: "x" });
  });

  it("la projection ignore un loan.update à base dont la ligne touchée a changé", async () => {
    const { runtime, origin } = await boot("in");
    const base = origin.lines.map(writeLineOf);
    await runtime.actions.returnLoan(origin.key, { returnedOn: "2026-12-20", lines: [{ ...impression, quantity: 2 }] });
    await runtime.outbox.enqueue(
      ops.loanUpdate(ops.systemClock, origin.key, {
        notes: "refusée",
        lines: [{ ...base[0], quantity: 1 }, base[1]],
        baseLines: base,
      }),
    );

    const [loan] = await readLoans(runtime.db);
    expect(loan.notes).toBeNull();
    expect(loan.lines.map((line) => [line.quantity, line.returnedQuantity])).toEqual([
      [2, 2],
      [2, 0],
    ]);
  });

  /** La ligne 1 est partie ailleurs ; le geste, parti d'avant, retire la ligne 2. */
  async function emptied() {
    const booted = await boot("in");
    const base = booted.origin.lines.map(writeLineOf);
    const loan = booted.server.state.loans[0];
    loan.lines = (loan.lines as unknown[]).slice(1);
    booted.state.online = true;
    await booted.runtime.refresh();
    booted.state.online = false;
    return { ...booted, base };
  }

  it("fusion vide : updateLoan refuse avant la file, en nommant la ligne de base absente", async () => {
    const { runtime, origin, base } = await emptied();
    // La ligne partie n'est plus sur le prêt : son nom vient du catalogue de l'appareil.
    await runtime.db.cards.put({ id: 1, name: "Carte 1" } as never);
    const patch = { lines: [base[0]], baseLines: base };

    const refusal = await runtime.actions.updateLoan(origin.key, patch).catch((error: unknown) => error);

    expect((refusal as LoanRefusedError).reasons).toEqual([staleLoanMessage(["Carte 1 (FR · TEST), sans deck"])]);
    expect(await linesSent(runtime)).toEqual([]);
  });

  it("fusion vide : la projection ignore l'opération, le prêt garde sa ligne", async () => {
    const { runtime, origin, base } = await emptied();
    await runtime.outbox.enqueue(
      ops.loanUpdate(ops.systemClock, origin.key, { notes: "refusée", lines: [base[0]], baseLines: base }),
    );

    const [loan] = await readLoans(runtime.db);
    expect(loan.notes).toBeNull();
    expect(loan.lines.map((line) => line.cardId)).toEqual([2]);
  });

  it("les références client de la base comptent pour les refus en cascade", () => {
    const operation = ops.loanUpdate(ops.systemClock, "id:4", {
      lines: [{ ...impression, quantity: 1 }],
      baseLines: [
        { ...impression, quantity: 1, deck: "ref:deck-a" },
        { ...impression, quantity: 1, inventory: "ref:inv-b" },
      ],
    });
    expect(JSON.stringify(referencesOf(operation))).toContain("deck-a");
    expect(JSON.stringify(referencesOf(operation))).toContain("inv-b");
  });
});
