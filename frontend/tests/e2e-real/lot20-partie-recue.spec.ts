import { expect, test } from "./support/backend";
import { expectCatalogDownloaded, expectSynced, openApp } from "./support/app";

/**
 * Lot 20 : un lien de Master of the Night ouvert dans l'application, contre le VRAI back.
 * La saisie arrive remplie, la partie est enregistrée, puis relue sur le serveur avec la
 * liste jouée comme version du deck.
 */
test("ouvre un lien de partie, l'enregistre et la retrouve avec la liste jouée", async ({ page, api }) => {
  const deck = await api.post<{ id: number }>("/decks", { name: "Banu Princes" }, 201);
  const [card] = await api.get<Array<{ id: number; vekn_id: number }>>("/cartes?limit=1");

  await openApp(page);
  await expectCatalogDownloaded(page);
  await expectSynced(page);

  await page.goto(
    `/#/parties?action=nouvelle&v=1&id=85e4d8d6ff1bb3d1&le=2026-12-29T20:15:00Z&joueurs=4&siege=3&pv=2.5&gw=1` +
      `&ref=g-h:${deck.id}&deck=${card.vekn_id}=12`,
  );
  const form = page.getByTestId("game-form");
  await expect(form.getByTestId("received-game")).toBeVisible();
  await expect(page).toHaveURL(/#\/parties$/);
  await expect(form.getByTestId("game-form-deck")).toHaveText("Banu Princes");
  await expect(form.getByTestId("game-form-venue")).toContainText("Master of the Night");
  await expect(form.getByTestId("game-form-seat-3")).toBeChecked();
  await expect(form.getByTestId("game-form-vp-value")).toContainText("2,5 VP");

  await page.getByTestId("game-form-submit").click();
  await expect(form).toHaveCount(0);
  await expectSynced(page);

  const games = await api.get<
    Array<{ player_count: number; venue_id: number | null; me: { seat: number | null; victory_points: number | null } }>
  >("/parties");
  expect(games).toHaveLength(1);
  expect(games[0]).toMatchObject({ player_count: 4, me: { seat: 3, victory_points: 2.5 } });
  expect(games[0].venue_id).not.toBeNull();
  const versions = await api.get<Array<{ cards: Array<{ card_id: number; quantity: number }> }>>(
    `/decks/${deck.id}/versions`,
  );
  expect(versions).toHaveLength(1);
  expect(versions[0].cards).toEqual([{ card_id: card.id, quantity: 12 }]);
});
