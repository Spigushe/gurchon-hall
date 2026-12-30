import type { Locator, Page } from "@playwright/test";

const DECK_MENUS: Record<string, "collection" | "share"> = {
  "deck-take-stock": "collection",
  "deck-checklist-link": "collection",
  "deck-share": "share",
  "deck-export": "share",
  "deck-export-game-link": "share",
};

/** Ouvre le menu du détail d'un deck qui range cette action, et la rend. */
export async function deckAction(page: Page, testId: string): Promise<Locator> {
  const toggle = page.getByTestId(`deck-menu-${DECK_MENUS[testId] ?? "edit"}`);
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  return page.getByTestId(testId);
}
