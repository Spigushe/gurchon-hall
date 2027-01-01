import { describe, expect, it } from "vitest";
import { describeOperation, gameLabel, type DescribeContext } from "../../../../src/features/sync/describeOperation";
import type { VtesOperation } from "../../../../src/offline/vtes";

/**
 * Libellés de la file, ligne « changements » : chaque champ modifié d'un
 * `update` apparaît dans le libellé, dans un ordre stable, et un `update` sans
 * champ connu se dit « modification ». L'utilisateur lit ces libellés pour
 * décider d'abandonner ou de corriger une opération refusée.
 */

const ctx: DescribeContext = {
  card: (id) => `carte ${id}`,
  set: (id) => `ext. ${id}`,
  deck: () => "deck « Banu »",
  player: () => "personne « Marc »",
  venue: () => "lieu « Club »",
  tournament: () => "tournoi « Coupe »",
  game: () => "partie du 24/10",
  inventory: () => "rangement « Classeur »",
  loan: () => "prêt",
};

const op = (value: unknown) => value as VtesOperation;
const describeIt = (value: unknown) => describeOperation(op(value), ctx);

describe("deck.update", () => {
  it("dit chaque changement, dans l'ordre", () => {
    const text = describeIt({
      type: "deck.update",
      deck: { deck_id: 1 },
      data: { archived: false, status: "complete", name: "Neuf", proxy_allowed: true, archetype: "x" },
    });
    expect(text).toBe(
      "Deck « Banu » : désarchivage, statut demandé, ignoré depuis la v2.3, renommage en « Neuf », autorisation des proxies, informations",
    );
  });

  it("archivage, interdiction des proxies et notes", () => {
    expect(describeIt({ type: "deck.update", deck: {}, data: { archived: true, proxy_allowed: false, notes: "n" } })).toBe(
      "Deck « Banu » : archivage, interdiction des proxies, informations",
    );
  });

  it("sans champ connu : « modification »", () => {
    expect(describeIt({ type: "deck.update", deck: {}, data: {} })).toBe("Deck « Banu » : modification");
  });
});

describe("venue.update, inventory.update, player.update", () => {
  it("lieu : nom, ville, notes", () => {
    expect(describeIt({ type: "venue.update", venue: {}, data: { name: "Tripot", city: "Lyon", notes: null } })).toBe(
      "Lieu « Club » : renommage en « Tripot », ville, notes",
    );
  });

  it("rangement : nom, genre, symbole, notes ; une couleur seule dit « symbole »", () => {
    expect(
      describeIt({ type: "inventory.update", inventory: {}, data: { name: "Boîte", kind: "box", icon: "x", notes: "n" } }),
    ).toBe("Rangement « Classeur » : renommage en « Boîte », genre, symbole, notes");
    expect(describeIt({ type: "inventory.update", inventory: {}, data: { color: "red" } })).toBe("Rangement « Classeur » : symbole");
  });

  it("joueur : renommé ou sans détail", () => {
    expect(describeIt({ type: "player.update", player: {}, data: { name: "Léa" } })).toBe("Personne « Marc » : renommage en « Léa »");
    expect(describeIt({ type: "player.update", player: {}, data: {} })).toBe("Personne « Marc » : modification");
  });
});

describe("tournament.update", () => {
  it("passage en multi-deck, règle de finale ignorée quand la règle de deck change aussi", () => {
    expect(describeIt({ type: "tournament.update", tournament: {}, data: { deck_policy: "multi", final_deck_rule: "x" } })).toBe(
      "Tournoi « Coupe » : passage en multi-deck",
    );
    expect(describeIt({ type: "tournament.update", tournament: {}, data: { final_deck_rule: "x" } })).toBe(
      "Tournoi « Coupe » : règle du deck de finale",
    );
  });

  it("tous les autres champs", () => {
    expect(
      describeIt({
        type: "tournament.update",
        tournament: {},
        data: {
          name: "Open",
          deck_policy: "mono",
          event_tier: "gp",
          round_count: 3,
          player_count: 20,
          my_ranking: 2,
          start_date: "2026-01-01",
          venue: null,
          format: "draft",
        },
      }),
    ).toBe(
      "Tournoi « Coupe » : renommage en « Open », passage en mono-deck, niveau, nombre de rondes, nombre de personnes, classement final, dates, lieu, informations",
    );
    expect(describeIt({ type: "tournament.update", tournament: {}, data: { end_date: "2026-01-02", notes: "n" } })).toBe(
      "Tournoi « Coupe » : dates, informations",
    );
  });
});

describe("game.update", () => {
  it("table et champs de la partie", () => {
    expect(
      describeIt({
        type: "game.update",
        game: {},
        table: [{}],
        data: { round_type: "final", tournament: null, venue: null, played_at: "x", player_count: 4, notes: "n" },
      }),
    ).toBe("Partie du 24/10 : table, ronde, tournoi, lieu, date, nombre de personnes, notes");
  });

  it("sans données : « modification » ; la table seule se dit « table »", () => {
    expect(describeIt({ type: "game.update", game: {} })).toBe("Partie du 24/10 : modification");
    expect(describeIt({ type: "game.update", game: {}, table: [{}] })).toBe("Partie du 24/10 : table");
  });
});

describe("autres libellés", () => {
  it("création de deck avec proxies autorisés", () => {
    expect(describeIt({ type: "deck.create", data: { name: "Guns", proxy_allowed: true } })).toBe(
      "Création du deck « Guns » (proxies autorisés)",
    );
    expect(describeIt({ type: "deck.create", data: { name: "Guns" } })).toBe("Création du deck « Guns »");
  });

  it("retrait d'une carte d'un deck", () => {
    expect(describeIt({ type: "deck_card.delete", deck: {}, card_id: 4, language_code: "fr", card_set_id: 2 })).toBe(
      "Deck « Banu » : retrait de carte 4 (fr, ext. 2)",
    );
  });

  it("la partie jouée : amicale, ronde sans numéro, finale", () => {
    const played_at = "2026-10-24T20:00:00+02:00";
    expect(gameLabel({ played_at, round_type: "preliminary", round_number: null })).toMatch(/, ronde$/);
    expect(gameLabel({ played_at, round_type: "final" })).toMatch(/, finale$/);
    expect(gameLabel({ played_at })).toMatch(/^Partie du /);
  });

  it("refuse un type d'opération inconnu d'une file plus récente", () => {
    expect(() => describeIt({ type: "futur.inconnu" })).toThrow();
  });
});
