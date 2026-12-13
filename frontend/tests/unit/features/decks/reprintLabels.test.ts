import { describe, expect, it } from "vitest";
import {
  boundedNotice,
  emptyChoicesLabel,
  missingSourcesLabel,
  ownedOptionLabel,
  recapLabel,
  reprintButtonLabel,
  transferHint,
} from "../../../../src/features/decks/reprint/reprintLabels";
import {
  adjustPick,
  clampCount,
  countBound,
  groupByExtension,
  heldParts,
  partHeld,
  toTransfers,
  transferNeed,
  trimPicks,
} from "../../../../src/features/decks/reprint/reprintModel";

describe("libellés du changement d'impression", () => {
  it("accorde les nombres", () => {
    expect(reprintButtonLabel("Blur (FR)")).toBe("Changer l'impression de Blur (FR)");
    expect(ownedOptionLabel("EN", "KMW", 1)).toBe("EN · KMW · 1 libre");
    expect(ownedOptionLabel("EN", "KMW", 3)).toBe("EN · KMW · 3 libres");
    expect(boundedNotice(1, "EN · KMW")).toBe("Ramené à 1 : EN · KMW n'a que 1 exemplaire libre.");
    expect(boundedNotice(2, "EN · KMW")).toBe("Ramené à 2 : EN · KMW n'a que 2 exemplaires libres.");
    expect(missingSourcesLabel(2)).toContain("Il manque 2 exemplaires");
    expect(transferHint(1, 2)).toBe("« Non rangé » couvre 1 exemplaire : 2 à prendre dans d'autres rangements.");
    expect(emptyChoicesLabel("real")).toContain("exemplaire libre");
    expect(emptyChoicesLabel("proxy")).toContain("aucune autre impression");
    // D16 : sur une ligne sans proxy, l'explication dit que les proxies changent librement d'impression.
    expect(emptyChoicesLabel("real", false)).toContain("Les proxies, eux, changent librement d'impression.");
    expect(emptyChoicesLabel("real", true)).not.toContain("proxies, eux");
    expect(emptyChoicesLabel("real")).not.toContain("proxies, eux");
  });

  it("résume ce qui va se passer", () => {
    expect(recapLabel("proxy", 1, "FR · TEST", [])).toBe("1 proxy passe en FR · TEST.");
    expect(recapLabel("proxy", 3, "FR · TEST", [])).toBe("3 proxies passent en FR · TEST.");
    expect(recapLabel("real", 2, "EN · KMW", [{ name: "Classeur", quantity: 1 }])).toBe(
      "2 exemplaires possédés passent en EN · KMW (1 de Classeur transférés dans « Non rangé »).",
    );
  });
});

describe("calcul du changement d'impression", () => {
  const target = { languageCode: "EN", cardSetId: 31, free: 3, freeInDeck: 1, elsewhere: [] };

  it("borne le nombre : la part, et pour des possédés les libres de l'impression", () => {
    expect(partHeld({ quantity: 4, proxyQuantity: 3 }, "proxy")).toBe(3);
    expect(partHeld({ quantity: 4, proxyQuantity: 3 }, "real")).toBe(1);
    expect(heldParts({ quantity: 4, proxyQuantity: 3 })).toEqual(["proxy", "real"]);
    expect(heldParts({ quantity: 3, proxyQuantity: 3 })).toEqual(["proxy"]);
    expect(countBound(5, "proxy", undefined)).toBe(5);
    expect(countBound(5, "real", target)).toBe(3);
    expect(countBound(5, "real", undefined)).toBe(0);
    expect(clampCount(9, 3)).toBe(3);
    expect(clampCount(0, 3)).toBe(1);
    expect(clampCount(2, 0)).toBe(1);
  });

  it("n'envoie que le nécessaire en transfert", () => {
    expect(transferNeed(3, "real", target)).toBe(2);
    expect(transferNeed(1, "real", target)).toBe(0);
    expect(transferNeed(3, "proxy", target)).toBe(0);
    expect(transferNeed(3, "real", undefined)).toBe(0);
  });

  it("répartit, retire et borne les rangements choisis", () => {
    const one = adjustPick({}, "id:2", 1, 2, 2);
    const two = adjustPick(one, "id:3", 1, 1, 2);
    expect(two).toEqual({ "id:2": 1, "id:3": 1 });
    expect(adjustPick(two, "id:2", 1, 2, 2)).toBe(two); // le compte y est
    expect(adjustPick({}, "id:2", -1, 2, 2)).toEqual({});
    expect(adjustPick(one, "id:2", -1, 2, 2)).toEqual({});
    expect(trimPicks(two, 1)).toEqual({ "id:2": 1 });
    expect(trimPicks(two, 5)).toBe(two);
    expect(toTransfers(two)).toEqual([
      { source: "id:2", quantity: 1 },
      { source: "id:3", quantity: 1 },
    ]);
  });

  it("regroupe les autres impressions par extension", () => {
    expect(
      groupByExtension([
        { languageCode: "EN", cardSetId: 4 },
        { languageCode: "FR", cardSetId: 4 },
        { languageCode: "EN", cardSetId: 2 },
      ]),
    ).toEqual([
      { cardSetId: 4, languages: ["EN", "FR"] },
      { cardSetId: 2, languages: ["EN"] },
    ]);
  });
});
