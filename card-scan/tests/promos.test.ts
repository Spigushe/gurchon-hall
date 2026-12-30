import { describe, expect, it } from "vitest";
import { catalogFromKrcg } from "../bench/krcg.ts";
import { parsePromos, promoCode, withPromos, type Promo, type PromoCard } from "../bench/promos.ts";
import { proposePrintings } from "../src/printing/proposePrintings.ts";

const cards: PromoCard[] = [
  { id: 1, printed_name: "Parijat, the Dark Oracle", advanced: false },
  { id: 2, printed_name: "The Barrens", advanced: false },
  { id: 3, printed_name: "Karsh", advanced: false },
  { id: 4, printed_name: "Karsh", advanced: true },
  { id: 5, printed_name: "Theo Bell", advanced: false },
  { id: 6, printed_name: "Theo Bell", advanced: false },
];

describe("parsePromos", () => {
  const page = `<p class="x">Parijat, the Dark Oracle (Full art) (April 2025 Promo) 2025-06-30<br>Barrens, The (in German) (2025 promo) 2025-02-10</p>
<p>Karsh (Advanced) (Promo Pack 1) 2019-04-08<br />Theo Bell (Promo) 2020-01-01</p>
<p>Porto de Santos (Brazil promo) Tournament legality date TBD</p><p>Carte&#8217;Inconnue 2021-01-01</p>`;
  const result = parsePromos(page, cards);

  it("lit le nom, les précisions et la date", () => {
    expect(result.promos[0]).toEqual({
      cardId: 1,
      name: "Parijat, the Dark Oracle",
      details: ["Full art", "April 2025 Promo"],
      listed: "2025-06-30",
    });
  });

  it("remet l'article devant et distingue la version avancée", () => {
    expect(result.promos.slice(1).map((promo) => promo.cardId)).toEqual([2, 4]);
  });

  it("met de côté un nom inconnu ou porté par deux cartes, et ignore une ligne sans date", () => {
    expect(result.unmatched).toEqual(["Theo Bell (Promo) 2020-01-01", "Carte’Inconnue 2021-01-01"]);
  });
});

describe("catalogFromKrcg", () => {
  it.each([
    ["PL", ["2020-11-30", "2024-01-01"]],
    ["PV", ["2020-11-30"]],
  ])("date la réimpression V5 du deck %s", (bundle, dates) => {
    const [card] = catalogFromKrcg(
      [{ id: 1, printed_name: "X", kind: "Library", prints: [{ set: { code: "V5" }, occurrences: [{ bundle }] }] }],
      [{ code: "V5", name: "Fifth Edition", release_date: "2020-11-30" }],
    );
    expect(card!.printings[0]!.dates).toEqual(dates);
  });
});

describe("withPromos", () => {
  const catalog = catalogFromKrcg(
    [{ id: 1, printed_name: "X", kind: "Library", prints: [{ set: { code: "V5" } }, { set: { code: "Promo" }, occurrences: [{ date: "2018-05-01" }] }] }],
    [{ code: "V5", name: "Fifth Edition", release_date: "2020-11-30" }],
  );
  const promo = (details: string[], listed: string): Promo => ({ cardId: 1, name: "X", details, listed });
  const art = promo(["Full art", "April 2025 Promo"], "2025-06-30");
  const [card] = withPromos(catalog, [art, promo(["Brazil promo 2020"], "2025-07-11"), promo(["Old"], "2018-09-09")]);

  it("ajoute les promos que krcg ignore, sous un code stable et accepté par les étiquettes", () => {
    expect(card!.printings.map((printing) => printing.setName)).toEqual([
      "Fifth Edition",
      "Promo",
      "Promo: Full art, April 2025 Promo",
      "Promo: Brazil promo 2020",
    ]);
    expect(card!.printings[2]!.setCode).toBe(promoCode(art));
    expect(promoCode(art)).toMatch(/^BC[0-9a-f]{8}$/);
  });

  it("date la promo de l'année qu'elle annonce", () => {
    expect(card!.printings[3]!.dates).toEqual(["2020-01-01"]);
  });

  it("ne la propose pas avant une extension de la même année", () => {
    const [first] = proposePrintings(card!, { year: 2020, holder: null, line: "© 2020" });
    expect(first!.printing.setCode).toBe("V5");
  });
});
