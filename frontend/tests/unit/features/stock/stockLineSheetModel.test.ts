import { describe, expect, it } from "vitest";
import {
  decksReminder,
  pooledBlocks,
  pooledPlan,
  pooledTotal,
  pooledTotalFloor,
  poolQuantity,
  poolRoom,
  quantityProblem,
  transferDestinations,
  transferProblem,
  transferSource,
  unsortedAfter,
  type LineBlock,
  type PoolDraft,
} from "../../../../src/features/stock/stockLineSheetModel";
import type { InventoryKey, LocalInventory, LocalStockLine } from "../../../../src/offline/vtes";

/**
 * Recette du Lot 14, R5 (décision du 2026-12-07) : en vue « Tout », la feuille
 * d'une ligne ne crée pas d'exemplaires en douce. « Non rangé » est la réserve ;
 * les autres rangements y prennent et y rendent leurs exemplaires par transfert.
 */

const NR = "id:1" as InventoryKey;
const GTEST = "id:2" as InventoryKey;
const ECH = "id:3" as InventoryKey;

const inventory = (key: InventoryKey, name: string, kind: LocalInventory["kind"]): LocalInventory =>
  ({ key, name, kind, aliases: [] }) as unknown as LocalInventory;
const INVENTORIES = [inventory(NR, "Non rangé", "unsorted"), inventory(GTEST, "GTEST", "binder"), inventory(ECH, "Échanges", "box")];

const block = (key: InventoryKey, owned: number, allocated = 0, notes: string | null = null): LineBlock => ({
  key,
  inventory: INVENTORIES.find((candidate) => candidate.key === key),
  name: INVENTORIES.find((candidate) => candidate.key === key)!.name,
  owned,
  free: owned - allocated,
  allocated,
  notes,
});

const draft = (patch: Partial<PoolDraft> = {}): PoolDraft => ({
  added: 0,
  quantities: new Map(),
  extras: [],
  notes: new Map(),
  ...patch,
});

describe("pooledBlocks", () => {
  it("garde les blocs quand « Non rangé » en a déjà un", () => {
    const blocks = [block(NR, 2), block(GTEST, 2)];
    expect(pooledBlocks(blocks, INVENTORIES)).toEqual(blocks);
  });

  it("met en tête un « Non rangé » sans entrée, pour pouvoir y ajouter des exemplaires", () => {
    const shown = pooledBlocks([block(GTEST, 4)], INVENTORIES);
    expect(shown.map((candidate) => [candidate.key, candidate.owned, candidate.placeholder ?? false])).toEqual([
      [NR, 0, true],
      [GTEST, 4, false],
    ]);
  });

  it("sans « Non rangé » connu, ne change rien", () => {
    const blocks = [block(GTEST, 4)];
    expect(pooledBlocks(blocks, INVENTORIES.slice(1))).toEqual(blocks);
  });
});

describe("réserve « Non rangé »", () => {
  // L'exemple de la recette : Ariete, 4 au total, 2 dans « Non rangé », 2 dans GTEST.
  const pool = block(NR, 2);
  const others = [block(GTEST, 2)];

  it("ce que les autres prennent ou rendent se lit sur « Non rangé »", () => {
    expect(poolQuantity(pool, others, draft())).toBe(2);
    expect(poolQuantity(pool, others, draft({ quantities: new Map([[GTEST, 3]]) }))).toBe(1);
    expect(poolQuantity(pool, others, draft({ quantities: new Map([[GTEST, 0]]) }))).toBe(4);
    expect(poolQuantity(pool, others, draft({ extras: [{ key: ECH, quantity: 2, notes: null }] }))).toBe(0);
  });

  it("borne l'ajout dans Échanges à ce que « Non rangé » a de libre, decks déduits", () => {
    expect(poolRoom(pool, others, draft())).toBe(2);
    expect(poolRoom(block(NR, 3, 2), others, draft())).toBe(1);
    expect(poolRoom(pool, others, draft({ extras: [{ key: ECH, quantity: 3, notes: null }] }))).toBe(-1);
  });

  it("monter le total ou baisser GTEST rend de la place", () => {
    expect(poolRoom(pool, others, draft({ added: 1 }))).toBe(3);
    expect(poolRoom(pool, others, draft({ quantities: new Map([[GTEST, 1]]) }))).toBe(3);
  });
});

describe("total de la ligne (recette du 2026-12-08)", () => {
  const pool = block(NR, 2);
  const others = [block(GTEST, 2)];

  it("seul l'ajout change le total ; ranger ou rendre le garde", () => {
    expect(pooledTotal(pool, others, draft())).toBe(4);
    expect(pooledTotal(pool, others, draft({ added: 1 }))).toBe(5);
    expect(pooledTotal(pool, others, draft({ quantities: new Map([[GTEST, 4]]), extras: [{ key: ECH, quantity: 0, notes: null }] }))).toBe(4);
  });

  it("le total ne descend pas sous ce que gardent les autres rangements et ce que jouent les decks", () => {
    expect(pooledTotalFloor(pool, others, draft())).toBe(2);
    expect(pooledTotalFloor(block(NR, 3, 2), others, draft())).toBe(4);
    expect(pooledTotalFloor(pool, others, draft({ quantities: new Map([[GTEST, 3]]) }))).toBe(3);
    expect(pooledTotalFloor(pool, others, draft({ added: 5 }))).toBe(2);
  });
});

describe("pooledPlan", () => {
  const pool = block(NR, 2);
  const others = [block(GTEST, 2)];

  it("refuse de prendre plus que « Non rangé » n'a de libre", () => {
    const plan = pooledPlan(pool, others, draft({ extras: [{ key: ECH, quantity: 3, notes: null }] }));
    expect(plan).toEqual({
      problem: "« Non rangé » n'a que 2 exemplaires libres : montez les exemplaires possédés pour en ranger davantage, ou baissez un autre rangement.",
    });
  });

  it("refuse un total sous ce qui est rangé ailleurs et ce que les decks jouent", () => {
    const plan = pooledPlan(block(NR, 3, 2), others, draft({ added: -2 }));
    expect(plan).toEqual({
      problem:
        "Le total ne descend pas sous 4 : 2 exemplaires dans d'autres rangements, 2 exemplaires joués par des decks dans « Non rangé ». Baissez d'abord un autre rangement.",
    });
    expect(pooledPlan(block(NR, 1), others, draft({ added: -2 }))).toEqual({
      problem: "Le total ne descend pas sous 2 : 2 exemplaires dans d'autres rangements. Baissez d'abord un autre rangement.",
    });
  });

  it("baisser le total et un rangement ensemble : il rend ses exemplaires, puis « Non rangé » baisse", () => {
    // Rien dans « Non rangé », 2 dans GTEST : GTEST à 0 et total à 0.
    const plan = pooledPlan({ ...block(NR, 0), placeholder: true }, others, draft({ added: -2, quantities: new Map([[GTEST, 0]]) }));
    expect(plan).toEqual({
      steps: [
        { kind: "transfer", source: GTEST, destination: NR, quantity: 2 },
        { kind: "save", key: NR, quantity: 0, notes: null },
      ],
    });
  });

  it("demande un rangement et au moins un exemplaire pour l'ajout", () => {
    expect(pooledPlan(pool, others, draft({ extras: [{ key: "", quantity: 1, notes: null }] }))).toEqual({
      problem: "Choisissez le rangement où ranger la carte.",
    });
    expect(pooledPlan(pool, others, draft({ extras: [{ key: ECH, quantity: 0, notes: null }] }))).toEqual({
      problem: "Rangez au moins un exemplaire.",
    });
  });

  it("l'ajout dans un autre rangement est un transfert depuis « Non rangé »", () => {
    expect(pooledPlan(pool, others, draft({ extras: [{ key: ECH, quantity: 2, notes: null }] }))).toEqual({
      steps: [{ kind: "transfer", source: NR, destination: ECH, quantity: 2 }],
    });
  });

  it("monter « Non rangé » écrit son entrée avant les transferts qui en ont besoin", () => {
    const plan = pooledPlan(pool, others, draft({ added: 1, extras: [{ key: ECH, quantity: 3, notes: null }] }));
    expect(plan).toEqual({
      steps: [
        { kind: "save", key: NR, quantity: 3, notes: null },
        { kind: "transfer", source: NR, destination: ECH, quantity: 3 },
      ],
    });
  });

  it("baisser GTEST lui rend ses exemplaires avant qu'un autre rangement les prenne", () => {
    const plan = pooledPlan(pool, others, draft({
      quantities: new Map([[GTEST, 0]]),
      extras: [{ key: ECH, quantity: 4, notes: null }],
    }));
    expect(plan).toEqual({
      steps: [
        { kind: "transfer", source: GTEST, destination: NR, quantity: 2 },
        { kind: "transfer", source: NR, destination: ECH, quantity: 4 },
      ],
    });
  });

  it("baisser « Non rangé » retire des exemplaires après les transferts, sur sa quantité finale", () => {
    const plan = pooledPlan(pool, others, draft({ added: -1, quantities: new Map([[GTEST, 1]]) }));
    expect(plan).toEqual({
      steps: [
        { kind: "transfer", source: GTEST, destination: NR, quantity: 1 },
        { kind: "save", key: NR, quantity: 2, notes: null },
      ],
    });
  });

  it("les notes s'écrivent en dernier, sur la quantité finale, jamais sur une entrée vidée", () => {
    const plan = pooledPlan(pool, [block(GTEST, 2), block(ECH, 1)], draft({
      quantities: new Map([[GTEST, 3], [ECH, 0]]),
      notes: new Map<InventoryKey, string | null>([[GTEST, "foil"], [ECH, "abîmée"], [NR, "à trier"]]),
    }));
    expect(plan).toEqual({
      steps: [
        { kind: "transfer", source: ECH, destination: NR, quantity: 1 },
        { kind: "transfer", source: NR, destination: GTEST, quantity: 1 },
        { kind: "save", key: NR, quantity: 2, notes: "à trier" },
        { kind: "save", key: GTEST, quantity: 3, notes: "foil" },
      ],
    });
  });

  it("refuse une note sur « Non rangé » quand il ne garde aucun exemplaire, plutôt que de la perdre (recette T1)", () => {
    const empty = block(NR, 0);
    expect(pooledPlan(empty, others, draft({ notes: new Map([[NR, "foil"]]) }))).toEqual({
      problem: "« Non rangé » ne garde aucun exemplaire : écrivez la note dans le rangement qui les reçoit.",
    });
    // Tout part vers GTEST : même refus. Effacer la note, elle, n'a rien à écrire.
    expect(pooledPlan(pool, others, draft({ quantities: new Map([[GTEST, 4]]), notes: new Map([[NR, "foil"]]) }))).toEqual({
      problem: expect.stringContaining("ne garde aucun exemplaire"),
    });
    expect(pooledPlan(empty, others, draft({ notes: new Map([[NR, null]]) }))).toEqual({ steps: [] });
  });

  it("plusieurs ajouts à la fois : un transfert chacun, bornés ensemble par « Non rangé » (recette du 2026-12-08)", () => {
    const alone = block(NR, 3);
    const two = draft({ added: 1, extras: [{ key: GTEST, quantity: 1, notes: null }, { key: ECH, quantity: 3, notes: "abîmées" }] });
    expect(poolRoom(alone, [], two)).toBe(0);
    expect(pooledPlan(alone, [], two)).toEqual({
      steps: [
        { kind: "save", key: NR, quantity: 4, notes: null },
        { kind: "transfer", source: NR, destination: GTEST, quantity: 1 },
        { kind: "transfer", source: NR, destination: ECH, quantity: 3 },
        { kind: "save", key: ECH, quantity: 3, notes: "abîmées" },
      ],
    });
    // Un exemplaire de trop pour les deux ensemble.
    const tooMany = draft({ extras: [{ key: GTEST, quantity: 1, notes: null }, { key: ECH, quantity: 3, notes: null }] });
    expect(pooledPlan(alone, [], tooMany)).toEqual({ problem: expect.stringContaining("n'a que 3 exemplaires libres") });
    // Un ajout sans rangement choisi bloque tout.
    expect(pooledPlan(alone, [], draft({ extras: [{ key: GTEST, quantity: 1, notes: null }, { key: "", quantity: 1, notes: null }] }))).toEqual({
      problem: "Choisissez le rangement où ranger la carte.",
    });
  });

  it("la note d'un ajout part après son transfert", () => {
    const plan = pooledPlan(pool, others, draft({ extras: [{ key: ECH, quantity: 1, notes: "échange Paul" }] }));
    expect(plan).toEqual({
      steps: [
        { kind: "transfer", source: NR, destination: ECH, quantity: 1 },
        { kind: "save", key: ECH, quantity: 1, notes: "échange Paul" },
      ],
    });
  });

  it("sans rien changer, n'écrit rien", () => {
    expect(pooledPlan(pool, others, draft())).toEqual({ steps: [] });
  });

  it("refuse un transfert tant que « Non rangé » n'a qu'une clé provisoire", () => {
    const provisional = { ...block(NR, 2), key: "id:0" as InventoryKey, inventory: inventory("id:0" as InventoryKey, "Non rangé", "unsorted") };
    expect(pooledPlan(provisional, others, draft({ quantities: new Map([[GTEST, 3]]) }))).toEqual({
      problem: "Les rangements sont en cours de lecture : réessayez dans un instant.",
    });
    // Une simple note n'a pas besoin de transfert.
    expect(pooledPlan(provisional, others, draft({ notes: new Map([[GTEST, "foil"]]) }))).toEqual({
      steps: [{ kind: "save", key: GTEST, quantity: 2, notes: "foil" }],
    });
  });
});

describe("garde-fous de la feuille d'une ligne", () => {
  const decksOf = (names: string[], takesFrom: InventoryKey = NR) =>
    names.map((name, index) => ({ deckKey: `id:${index + 1}` as const, name, count: 1, takesFrom, from: "Non rangé" }));

  it("quantityProblem : entier à 0 ou plus, jamais sous ce que les decks jouent", () => {
    expect(quantityProblem(-1, undefined)).toMatch(/entier, 0 ou plus/);
    expect(quantityProblem(1.5, undefined)).toMatch(/entier, 0 ou plus/);
    expect(quantityProblem(3_000_000_000, undefined)).toMatch(/entier, 0 ou plus/);
    expect(quantityProblem(2, block(NR, 5, 3))).toBe(
      "Dans « Non rangé », 3 exemplaires sont joués par des decks : la quantité ne descend pas sous 3.",
    );
    expect(quantityProblem(0, block(NR, 5, 1))).toMatch(/1 exemplaire est joué/);
    expect(quantityProblem(3, block(NR, 5, 3))).toBeNull();
  });

  it("transferSource : le bloc source et les decks qui y puisent, sinon rien", () => {
    const line = {
      zones: [
        { kind: "inventory", inventoryKey: NR, owned: 4, count: 3, notes: null },
        { kind: "deck", deckKey: "id:7", count: 1, takesFrom: NR },
        { kind: "deck", deckKey: "id:8", count: 1, takesFrom: GTEST },
      ],
    } as unknown as LocalStockLine;
    const context = { inventories: INVENTORIES, deckNames: new Map([["id:7", "Guns"]]) };
    const source = transferSource(line, context, NR);
    expect(source?.block.owned).toBe(4);
    expect(source?.decks.map((deck) => deck.name)).toEqual(["Guns"]);
    expect(transferSource(line, context, ECH)).toBeUndefined();
  });

  it("decksReminder : se tait sans exemplaire joué, nomme les decks, dit ce qui peut partir", () => {
    expect(decksReminder({ block: block(NR, 3), decks: [] })).toBeNull();
    expect(decksReminder({ block: block(NR, 3, 2), decks: decksOf(["Guns", "Banu"]) })).toBe(
      "2 exemplaires restent joués par Guns, Banu et ne bougent pas : 1 au plus peuvent partir.",
    );
    expect(decksReminder({ block: block(NR, 1, 1), decks: [] })).toBe(
      "1 exemplaire reste joué par des decks et ne bouge pas : aucun ne peut partir.",
    );
  });

  it("transferProblem : destination, quantité entière, exemplaires libres", () => {
    const source = { block: block(NR, 3, 1), decks: [] };
    expect(transferProblem(source, undefined, 1)).toBe("Choisissez le rangement de destination.");
    expect(transferProblem(source, INVENTORIES[1], 0)).toBe("La quantité à ranger est un entier, 1 ou plus.");
    expect(transferProblem(source, INVENTORIES[1], 1.5)).toBe("La quantité à ranger est un entier, 1 ou plus.");
    expect(transferProblem(source, INVENTORIES[1], 3)).toBe("Au plus 2 exemplaires à ranger (le reste est joué par des decks).");
    expect(transferProblem({ block: block(NR, 2, 2), decks: [] }, INVENTORIES[1], 1)).toMatch(/Aucun exemplaire libre/);
    expect(transferProblem(source, INVENTORIES[1], 2)).toBeNull();
    expect(transferDestinations(INVENTORIES, NR).map((inventory) => inventory.key)).toEqual([GTEST, ECH]);
  });

  it("unsortedAfter : ce qui reste dans « Non rangé » après un mouvement", () => {
    const blocks = [block(NR, 5), block(GTEST, 2)];
    expect(unsortedAfter(blocks, INVENTORIES, { source: NR, destination: GTEST, quantity: 2 })).toBe(3);
    expect(unsortedAfter(blocks, INVENTORIES, { source: GTEST, destination: NR, quantity: 1 })).toBe(6);
    expect(unsortedAfter(blocks, [INVENTORIES[1]], { quantity: 1 })).toBe(0);
  });

  it("vue « Tout » : un rangement dont la quantité passe sous ce que les decks jouent bloque le plan", () => {
    const others = [block(GTEST, 4, 3)];
    const plan = pooledPlan(block(NR, 1), others, draft({ quantities: new Map([[GTEST, 1]]) }));
    expect(plan).toEqual({ problem: expect.stringContaining("la quantité ne descend pas sous 3") });
  });

  it("vue « Tout » : un rangement ajouté sans choix, ou à zéro, bloque le plan", () => {
    const pool = block(NR, 5);
    expect(pooledPlan(pool, [], draft({ extras: [{ key: "", quantity: 1, notes: null }] }))).toEqual({
      problem: "Choisissez le rangement où ranger la carte.",
    });
    expect(pooledPlan(pool, [], draft({ extras: [{ key: ECH, quantity: 0, notes: null }] }))).toEqual({
      problem: "Rangez au moins un exemplaire.",
    });
  });

  it("vue « Tout » : un total négatif ou hors entier est refusé", () => {
    expect(pooledPlan(block(NR, 1), [], draft({ added: 2_147_483_647 }))).toEqual({
      problem: "Le nombre d'exemplaires est un entier, 0 ou plus.",
    });
  });
});
