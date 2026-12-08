import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DeckSymbol, InventorySymbol } from "../../../src/components/InventorySymbol";
import { INVENTORY_COLOR_LABELS, INVENTORY_ICON_LABELS } from "../../../src/components/inventoryLabels";
import { INVENTORY_COLORS, INVENTORY_ICONS } from "../../../src/offline/vtes";

// Les tests tournent depuis frontend/ : la feuille de tokens se lit par son chemin.
const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");
const token = (name: string): string => {
  const match = new RegExp("--" + name + ": *(#[0-9a-f]{6})", "i").exec(css);
  if (!match) throw new Error(`token --${name} introuvable dans index.css`);
  return match[1];
};

/** Luminance relative WCAG 2.x d'une couleur `#rrggbb`. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string): number => {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

describe("symbole de rangement (D1, P2)", () => {
  it("dessine chacun des trente-deux pictogrammes, avec son nom français", () => {
    expect(INVENTORY_ICONS).toHaveLength(32);
    for (const icon of INVENTORY_ICONS) {
      const { container, unmount } = render(<InventorySymbol icon={icon} color="violet" />);
      expect(container.querySelector("svg"), icon).not.toBeNull();
      expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
      expect(INVENTORY_ICON_LABELS[icon], icon).toBeTruthy();
      unmount();
    }
  });

  it("chaque teinte a son nom français et sa valeur : neutral et violet rendent la rampe neutre et l'accent, les huit autres leur token", () => {
    const expected: Record<string, string> = {
      neutral: "var(--color-neutral-300)",
      violet: "var(--color-accent)",
    };
    for (const color of INVENTORY_COLORS) {
      expect(INVENTORY_COLOR_LABELS[color], color).toBeTruthy();
      const { container, unmount } = render(<InventorySymbol icon="star" color={color} />);
      const symbol = container.querySelector<HTMLElement>(".inventory-symbol")!;
      expect(symbol).toHaveAttribute("data-color", color);
      expect(symbol.style.color).toBe(expected[color] ?? `var(--color-inventory-${color})`);
      unmount();
    }
  });

  it("le symbole d'un deck est un seul pictogramme décoratif", () => {
    const { container } = render(<DeckSymbol />);
    expect(container.querySelector(".inventory-symbol--deck svg")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("tokens des teintes de rangement (D1)", () => {
  const background = token("color-bg");
  const surface = token("color-surface");
  const swatches: Record<string, string> = {
    neutral: token("color-neutral-300"),
    violet: token("color-accent"),
    ...Object.fromEntries(
      INVENTORY_COLORS.filter((color) => color !== "neutral" && color !== "violet").map((color) => [
        color,
        token(`color-inventory-${color}`),
      ]),
    ),
  };

  it("les huit teintes nouvelles sont des tokens, en plus de neutral et violet", () => {
    expect(Object.keys(swatches).sort()).toEqual([...INVENTORY_COLORS].sort());
    expect(INVENTORY_COLORS.filter((color) => css.includes(`--color-inventory-${color}:`))).toHaveLength(8);
  });

  it.each(INVENTORY_COLORS)("%s : 4,5:1 au moins sur color-bg et sur color-surface", (color) => {
    expect(contrast(swatches[color], background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(swatches[color], surface)).toBeGreaterThanOrEqual(4.5);
  });
});
