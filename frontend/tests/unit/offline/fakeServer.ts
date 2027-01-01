import createClient from "openapi-fetch";
import type { paths } from "../../../src/api-client/schema.d.ts";
import { mergeLoanLines, staleLoanMessage } from "../../../src/offline/vtes/loanDeck";
import type { ApiClient } from "../../../src/offline/vtes/types";
import { legacyListItem, searchItem, type CardSearchItem } from "./fixtures/syntheticCatalog";

/**
 * Serveur factice en mémoire, derrière un `fetch` injecté dans le vrai client
 * `openapi-fetch` : la sérialisation, les chemins et les formes de réponse sont
 * ceux du contrat, seule la logique métier est ici (réduite à ce que les tests
 * exercent). Il reproduit ce qui compte pour l'idempotence : un journal indexé
 * par `operation_id`, une empreinte du corps, et le verdict mémorisé rendu en
 * `replayed`.
 *
 * Lot 4 : chaque carte n'a qu'une impression (`CARD_SET_ID`), et le versement
 * de produit range sous cette même extension — assez pour exercer l'extension
 * dans les clés sans construire un catalogue multi-impressions ici (ce cas est
 * couvert par les tests d'overlay/clés Dexie, sur des données construites à la
 * main).
 *
 * Lot Chercher : `GET /cartes` rend la forme du contrat (`CardSearchItem`,
 * détails compris) sur `state.catalog`, que les tests remplacent par un
 * catalogue synthétique (`fixtures/syntheticCatalog.ts`), au-delà de 200 cartes
 * si besoin : la pagination `limit`/`offset` est celle du contrat.
 * `legacyCatalog` fait rendre la forme d'avant le lot, sans détails.
 */

export const CARD_SET_ID = 9;

/** Le « Non rangé » du compte factice (Lot 14) : le seul rangement, identifiant 1. */
export const UNSORTED_ID = 1;

export const CARD_SETS = [
  { id: CARD_SET_ID, abbrev: "TEST", full_name: "Extension de test", release_date: "2020-01-01", company: null, is_placeholder: false },
] as const;

export const CARDS = [
  { id: 1, vekn_id: 100001, name: "Élan vital", category: "library" },
  { id: 2, vekn_id: 100002, name: "Œuvre", category: "library" },
  { id: 3, vekn_id: 200001, name: "Theo Bell", category: "crypt" },
] as const;

type Json = Record<string, unknown>;

interface Verdict {
  outcome: "applied" | "rejected";
  type: string;
  client_ref: string | null;
  resource: Json | null;
  error: { code: string; message: string } | null;
  processed_at: string;
}

/** Pratique de jeu (Lot 7) : état du serveur factice, en snake_case comme le contrat. */
export interface FakePlayer {
  id: number;
  name: string;
  is_me: boolean;
}
export interface FakeVenue {
  id: number;
  name: string;
  city: string | null;
  notes: string | null;
}
export interface FakeTournament {
  id: number;
  name: string;
  start_date: string;
  end_date: string | null;
  venue_id: number | null;
  deck_policy: string;
  format: string;
  event_tier: string;
  final_deck_rule: string | null;
  round_count: number | null;
  player_count: number | null;
  my_ranking: number | null;
  notes: string | null;
  updated_at: string;
}
export interface FakeParticipation {
  /** `null` pour un adversaire non nommé (Lot 8, P6) ; `-1` pour un joueur que le serveur n'a pas su résoudre. */
  player_id: number | null;
  is_me: boolean;
  deck_id: number | null;
  /** Version figée (Lot 8) : le serveur factice ne fige rien, un test la pose à la main. */
  deck_version_id?: number | null;
  deck_version_number?: number | null;
  seat: number | null;
  victory_points: number | null;
  game_win: boolean | null;
  opponent_deck_name?: string | null;
  opponent_deck_archetype?: string | null;
  opponent_clan_id?: number | null;
  notes: string | null;
}

/** Une version de deck figée, dans la forme de `DeckVersionRead` (Lot 8). */
export interface FakeDeckVersion {
  id: number;
  deck_id: number;
  number: number;
  created_at: string;
  crypt_count: number;
  library_count: number;
  cards: Array<{ card_id: number; quantity: number }>;
}
export interface FakeGame {
  id: number;
  played_at: string;
  venue_id: number | null;
  tournament_id: number | null;
  round_number: number | null;
  round_type: string;
  player_count: number;
  notes: string | null;
  updated_at: string;
  participations: FakeParticipation[];
}

/** `TutorialProgressRead` tel que le serveur le rend (Lot 19). */
export interface FakeTutorialProgress {
  tutorial_key: string;
  status: "dismissed" | "completed";
  created_at: string;
  updated_at: string;
}

export interface FakeServer {
  client: ApiClient;
  state: {
    stock: Map<
      string,
      {
        card_id: number;
        language_code: string;
        card_set_id: number;
        quantity_owned: number;
        notes: string | null;
      }
    >;
    decks: Array<{
      id: number;
      name: string;
      discriminator: string;
      client_ref: string | null;
      proxy_allowed: boolean;
      archetype?: string | null;
      archived_at: string | null;
      /** Lot 9 : facultatifs, un deck posé à la main dans un test d'avant le lot ne les a pas. */
      status?: "draft" | "active";
      notes?: string | null;
      vdb_deck_id?: string | null;
    }>;
    deckCards: Array<{
      deck_id: number;
      card_id: number;
      language_code: string;
      card_set_id: number;
      quantity: number;
      proxy_quantity: number;
    }>;
    languages: string[];
    /** `GET /inventaires` (Lot 14) : « Non rangé » seul, les tests y ajoutent leurs rangements. */
    inventories: Json[];
    /**
     * `GET /prets` (Lot 14b) : vide par défaut, les tests y posent leurs prêts dans la
     * forme de `LoanRead`. `POST /sync` range les `loan.*` sans en tenir la
     * comptabilité (la règle est celle du serveur, testée côté back) : une création
     * y ajoute un prêt, une suppression le retire, `loan.return` est accepté tel
     * quel, et `loan.update` d'un emprunt tient les proxies des decks qu'il sert
     * (refus compris, `updateBorrowedLines`). Avec `base_lines`, les lignes sont
     * d'abord fusionnées (D37, `mergedWrites`).
     */
    loans: Json[];
    /** Scans waiting for validation (Lot 22), in the shape of `ScanRead`. */
    scans: Json[];
    /** Answer to the next `PUT /scans/{id}`, once; empty: accepted. */
    scanAnswers: Array<{ status: number; code?: string }>;
    /** `kept_if_corrected` of the scans received from now on. */
    scanKept: boolean;
    players: FakePlayer[];
    venues: FakeVenue[];
    tournaments: FakeTournament[];
    games: FakeGame[];
    /** Decks admis en finale rendus par `GET /tournois/{id}` (par identifiant de tournoi). */
    admissible: Map<number, number[]>;
    /** Versions servies par `GET /decks/{id}/versions` (Lot 8). */
    deckVersions: FakeDeckVersion[];
    /** `deck_versions` rendues par `GET /tournois/{id}` (par identifiant de tournoi, Lot 8). */
    tournamentDeckVersions: Map<
      number,
      Array<{ deck_id: number; deck_version_id: number; deck_version_number: number; frozen_by_game_id: number }>
    >;
    /**
     * Comptes-rendus (lot Compte-rendu), par identifiant de tournoi : `report`
     * rendu par `GET /tournois/{id}`, et l'instantané de chaque version servi
     * par `GET /tournois/{id}/compte-rendu/versions/{n}`. Absent : `report: null`.
     */
    reports: Map<number, { read: FakeReportRead; snapshots: Map<number, unknown> }>;
    journal: Map<string, { fingerprint: string; verdict: Verdict }>;
    /**
     * Progression des tutoriels (Lot 19) servie par `GET /moi/tutoriels`, par clé :
     * `tutorial.record` y applique la règle du serveur (le plus avancé l'emporte).
     */
    tutorials: Map<string, FakeTutorialProgress>;
    /** Plafond de lignes par compte au-delà duquel une clé nouvelle est refusée (`conflict`) ; 100 comme le serveur. */
    tutorialLimit: number;
    /**
     * Types d'opérations que le serveur factice refuse (`invalid`), pour obtenir
     * un refus sans champ à corriger. Vide par défaut ; avant le Lot 9, il ne
     * gérait pas `deck.update` et les tests de l'écran Synchronisation s'en
     * servaient comme refus : ils le demandent désormais ici.
     */
    refusedTypes: Set<string>;
    requests: Array<{ method: string; path: string; body: unknown }>;
    /** Nombre de fois où un versement de produit a réellement été appliqué. */
    depositsApplied: number;
    /** Catalogue servi par `GET /cartes`, dans la forme du contrat. */
    catalog: CardSearchItem[];
    /** `GET /cartes/version` (Lot 22); null, as on a server without an import since R26. */
    catalogVersion: string | null;
    /** Vrai : `GET /cartes` rend la forme d'avant le lot Chercher (ancien serveur). */
    legacyCatalog: boolean;
  };
  /** Comportement du prochain appel `POST /sync`. */
  next: {
    /** Coupe avant que le serveur ne voie la requête. */
    networkFailure: boolean;
    /** Le serveur applique le lot, mais la réponse se perd. */
    loseResponse: boolean;
    /** Statut HTTP forcé (500, 503, 422…). */
    status: number | null;
    /** Fait échouer les prochains `GET` (rafraîchissement). */
    getStatus: number | null;
    /** Limite `getStatus` aux `GET` de ce chemin exact (« /prets ») ; tous les `GET` si nul. */
    getStatusOn: string | null;
    /**
     * Retient chaque `GET /cartes` jusqu'à ce que la promesse se résolve
     * (Lot 12, D2) : fige l'état « catalogue en cours de chargement ».
     */
    catalogGate: Promise<void> | null;
  };
  addBulkStock(count: number): void;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** `TournamentReportRead` tel que le serveur le rend (lot Compte-rendu). */
export interface FakeReportRead {
  tournament_id: number;
  include_opponent_notes: boolean;
  include_my_notes: boolean;
  show_previous_versions: boolean;
  token: string | null;
  created_at: string;
  versions: Array<{ number: number; created_at: string }>;
}

export function createFakeServer(): FakeServer {
  const state: FakeServer["state"] = {
    stock: new Map(),
    decks: [],
    deckCards: [],
    languages: ["EN", "FR", "ES", "XX"],
    inventories: [
      {
        id: UNSORTED_ID,
        name: "Non rangé",
        kind: "unsorted",
        icon: null,
        color: null,
        notes: null,
        entry_count: 0,
        copy_count: 0,
        deck_count: 0,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-11-01T00:00:00Z",
      },
    ],
    loans: [],
    scans: [],
    scanAnswers: [],
    scanKept: false,
    players: [{ id: 1, name: "Moi", is_me: true }],
    venues: [],
    tournaments: [],
    games: [],
    admissible: new Map(),
    deckVersions: [],
    tournamentDeckVersions: new Map(),
    reports: new Map(),
    journal: new Map(),
    tutorials: new Map(),
    tutorialLimit: 100,
    refusedTypes: new Set(),
    requests: [],
    depositsApplied: 0,
    catalog: CARDS.map((card) => searchItem({ ...card, cardSetIds: [CARD_SET_ID] })),
    catalogVersion: null,
    legacyCatalog: false,
  };
  const next: FakeServer["next"] = {
    networkFailure: false,
    loseResponse: false,
    status: null,
    getStatus: null,
    getStatusOn: null,
    catalogGate: null,
  };
  let nextDeckId = 1;
  let nextPlayerId = 2;
  let nextVenueId = 1;
  let nextTournamentId = 1;
  let nextGameId = 1;
  let nextLoanId = 1;
  let clockTick = 0;
  /** Horodatage croissant : `updated_at` change à chaque écriture, comme au serveur. */
  const tick = () => `2026-09-20T12:${String(Math.floor(clockTick / 60)).padStart(2, "0")}:${String(clockTick++ % 60).padStart(2, "0")}Z`;
  /** Références client liées, par genre (le journal du serveur). */
  const bound = new Map<string, { kind: string; id: number }>();
  const fold = (text: string) =>
    text
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .trim()
      .toLowerCase();

  const fingerprint = (op: Json) => JSON.stringify(op, Object.keys(op).sort());
  const stockKey = (cardId: unknown, language: unknown, cardSetId: unknown) =>
    `${cardId}|${language}|${cardSetId}`;

  function resolveDeck(ref: { deck_id?: number | null; client_ref?: string | null }) {
    return ref.deck_id != null
      ? state.decks.find((deck) => deck.id === ref.deck_id)
      : state.decks.find((deck) => deck.client_ref === ref.client_ref);
  }

  /** Une référence client de deck que rien n'a liée (`unresolved_client_ref`). */
  const unresolvedDeck = (line: Json) => {
    const deck = line.deck as { deck_id?: number; client_ref?: string } | undefined;
    return deck !== undefined && deck.deck_id === undefined && !resolveDeck(deck);
  };

  /**
   * Un deck supprimé (absent des decks) ne prête plus de cartes (`_resolve_source`) ; une ligne
   * entièrement rendue le garde.
   */
  const lendsFromDeletedDeck = (line: Json) => {
    const deck = line.deck as { deck_id?: number; client_ref?: string } | undefined;
    if (deck === undefined || resolveDeck(deck)) return false;
    const returned = ((line.returns as Json[] | undefined) ?? []).reduce((sum, item) => sum + (item.quantity as number), 0);
    return (line.quantity as number) > returned;
  };
  const DELETED_DECK = "Le deck est supprimé : il ne peut plus prêter de cartes.";

  const resolveRef = (kind: string, ref: Json | null | undefined): number | null => {
    if (!ref) return null;
    const idKey = `${kind}_id`;
    if (typeof ref[idKey] === "number") return ref[idKey] as number;
    const found = bound.get(String(ref.client_ref));
    return found && found.kind === kind ? found.id : null;
  };

  /** Une ligne de prêt écrite, relue comme `LoanLineRead` (le serveur factice ne tient pas les libres). */
  function loanLineRead(line: Json, direction: unknown): Json {
    const returns = ((line.returns as Json[] | undefined) ?? []).map((item) => ({
      returned_on: item.returned_on,
      quantity: item.quantity,
    }));
    const deck = line.deck as Json | null | undefined;
    return {
      card_id: line.card_id,
      language_code: line.language_code,
      card_set_id: line.card_set_id,
      quantity: line.quantity,
      inventory_id: direction === "out" && !deck ? (resolveRef("inventory", line.inventory as Json) ?? UNSORTED_ID) : null,
      // Une ligne sortante tirée d'un deck, ou une ligne d'emprunt qui sert un deck (Lot 14b, C19).
      // Par identifiant, un deck supprimé se résout encore (`refs.resolve_deck`).
      deck_id: deck ? (resolveDeck(deck)?.id ?? (deck.deck_id as number | undefined) ?? null) : null,
      returned_quantity: returns.reduce((sum, item) => sum + (item.quantity as number), 0),
      returns,
      card: cardSummary(line.card_id as number),
    };
  }

  /**
   * Ce que le serveur fait à la ligne d'un deck qu'un emprunt sert (C20, C21) : ses
   * proxies baissent à l'entrée, remontent à la sortie, et l'autorisation de proxy est
   * rendue. Le serveur factice ne juge ni le statut ni les bornes.
   */
  function borrowInto(deckId: unknown, line: Json, change: number) {
    const deck = state.decks.find((item) => item.id === deckId);
    const found = state.deckCards.find(
      (item) =>
        item.deck_id === deckId &&
        item.card_id === line.card_id &&
        item.language_code === line.language_code &&
        item.card_set_id === line.card_set_id,
    );
    if (!deck || !found) return;
    found.proxy_quantity -= change;
    if (change < 0) deck.proxy_allowed = true;
  }

  /** Exemplaires empruntés tenus par des lignes relues, par deck et impression. */
  function servedBy(lines: Json[]): Map<string, { line: Json; count: number }> {
    const served = new Map<string, { line: Json; count: number }>();
    for (const line of lines) {
      if (line.deck_id == null) continue;
      const slot = `${line.deck_id}|${line.card_id}|${line.language_code}|${line.card_set_id}`;
      served.set(slot, { line, count: (served.get(slot)?.count ?? 0) + outstandingOf(line) });
    }
    return served;
  }

  /**
   * `loan.update` des lignes d'un emprunt, comme le serveur (`_borrowing_changes`,
   * `_check_borrowing`) : la différence par deck et impression, une entrée refusée
   * sur un deck archivé ou sans assez de proxies, rien d'écrit en cas de refus.
   */
  function updateBorrowedLines(found: Json, writes: Json[]): { code: string; message: string } | null {
    if (writes.some(unresolvedDeck)) {
      return { code: "unresolved_client_ref", message: "Aucun deck n'a été créé sous cette référence client." };
    }
    const before = servedBy(found.lines as Json[]);
    const lines = writes.map((line) => loanLineRead(line, "in"));
    const after = servedBy(lines);
    const changes = [...new Set([...before.keys(), ...after.keys()])].map((slot) => ({
      line: (after.get(slot) ?? before.get(slot))!.line,
      change: (after.get(slot)?.count ?? 0) - (before.get(slot)?.count ?? 0),
    }));
    for (const { line, change } of changes) {
      if (change <= 0) continue;
      const deck = state.decks.find((item) => item.id === line.deck_id)!;
      if (deck.archived_at !== null) return { code: "conflict", message: "deck archivé" };
      const proxies = state.deckCards
        .filter(
          (item) =>
            item.deck_id === line.deck_id &&
            item.card_id === line.card_id &&
            item.language_code === line.language_code &&
            item.card_set_id === line.card_set_id,
        )
        .reduce((sum, item) => sum + item.proxy_quantity, 0);
      if (change > proxies) return { code: "conflict", message: "pas assez de proxies à remplacer" };
    }
    found.lines = lines;
    for (const { line, change } of changes) if (change !== 0) borrowInto(line.deck_id, line, change);
    return null;
  }

  /** D37 : les lignes d'un `loan.update` à base, fusionnées avec celles du prêt ; `null` en cas de conflit. */
  function mergedWrites(found: Json, data: Json): Json[] | null {
    // La résolution de `lines` passe avant la fusion : un deck non résolu garde son refus (`unresolved_client_ref`).
    if ((data.lines as Json[]).some(unresolvedDeck)) {
      return data.lines as Json[];
    }
    const keyed = (line: Json) => ({
      key: [line.card_id, line.language_code, line.card_set_id, line.inventory_id, line.deck_id].join("|"),
      quantity: line.quantity as number,
      returns: (line.returns as Json[]).map((item) => [item.returned_on as string, item.quantity as number] as const),
      line,
    });
    const read = (writes: unknown) => (writes as Json[]).map((line) => keyed(loanLineRead(line, found.direction)));
    const outcome = mergeLoanLines(read(data.base_lines), read(data.lines), (found.lines as Json[]).map(keyed));
    if ("conflicts" in outcome) return null;
    return outcome.merged.map(({ line }) => ({
      ...line,
      deck: line.deck_id === null ? undefined : { deck_id: line.deck_id },
      inventory: line.inventory_id === null ? undefined : { inventory_id: line.inventory_id },
    }));
  }

  const outstandingOf = (line: Json) =>
    (line.quantity as number) - ((line.returned_quantity as number | undefined) ?? 0);

  function applyLoan(
    op: Json,
    refuse: (code: string, message: string) => Verdict,
    ok: (resource: Json) => Verdict,
  ): Verdict {
    const data = (op.data ?? {}) as Json;
    if (op.type === "loan.create") {
      const playerId = resolveRef("player", data.player as Json);
      if (playerId === null) return refuse("unresolved_client_ref", "Aucune personne n'a été créée sous cette référence client.");
      if (data.direction === "out" && ((data.lines as Json[]) ?? []).some(lendsFromDeletedDeck)) {
        return refuse("conflict", DELETED_DECK);
      }
      const id = nextLoanId++;
      state.loans.push({
        id,
        direction: data.direction,
        player_id: playerId,
        lent_on: data.lent_on,
        due_on: (data.due_on as string | null | undefined) ?? null,
        notes: (data.notes as string | null | undefined) ?? null,
        lines: ((data.lines as Json[]) ?? []).map((line) => loanLineRead(line, data.direction)),
        created_at: "2026-09-20T12:00:00Z",
        updated_at: "2026-09-20T12:00:00Z",
      });
      if (typeof op.client_ref === "string") bound.set(op.client_ref, { kind: "loan", id });
      if (data.direction === "in") {
        for (const line of state.loans[state.loans.length - 1].lines as Json[]) {
          if (line.deck_id != null) borrowInto(line.deck_id, line, outstandingOf(line));
        }
      }
      return ok({ kind: "loan", loan_id: id });
    }
    const id = resolveRef("loan", op.loan as Json);
    const found = state.loans.find((loan) => loan.id === id);
    if (!found) return refuse("not_found", "Prêt introuvable.");
    if (op.type === "loan.delete") {
      if (found.direction === "in") {
        for (const line of found.lines as Json[]) if (line.deck_id != null) borrowInto(line.deck_id, line, -outstandingOf(line));
      }
      state.loans.splice(state.loans.indexOf(found), 1);
      return ok({ kind: "loan", loan_id: id });
    }
    if (op.type === "loan.update") {
      // La résolution de `lines` passe avant toute écriture et avant la fusion.
      if (found.direction === "out" && ((data.lines as Json[] | undefined) ?? []).some(lendsFromDeletedDeck)) {
        return refuse("conflict", DELETED_DECK);
      }
      if (data.player !== undefined) found.player_id = resolveRef("player", data.player as Json);
      for (const field of ["lent_on", "due_on", "notes"]) if (data[field] !== undefined) found[field] = data[field];
      const writes = data.base_lines === undefined ? (data.lines as Json[] | undefined) : mergedWrites(found, data);
      if (writes === null) return refuse("conflict", staleLoanMessage(["une ligne"]));
      if (writes !== undefined && found.direction === "in") {
        const error = updateBorrowedLines(found, writes);
        if (error) return refuse(error.code, error.message);
      } else if (writes !== undefined) {
        found.lines = writes.map((line) => loanLineRead(line, found.direction));
      }
    } else {
      // loan.return : un delta, ajouté au retour du même jour.
      for (const given of data.lines as Json[]) {
        const line = (found.lines as Json[]).find(
          (item) =>
            item.card_id === given.card_id && item.language_code === given.language_code && item.card_set_id === given.card_set_id,
        );
        if (!line) return refuse("not_found", "Cette ligne n'est pas dans le prêt.");
        if (found.direction === "in" && line.deck_id != null) borrowInto(line.deck_id, line, -(given.quantity as number));
        const returns = line.returns as Json[];
        const sameDay = returns.find((item) => item.returned_on === data.returned_on);
        if (sameDay) sameDay.quantity = (sameDay.quantity as number) + (given.quantity as number);
        else returns.push({ returned_on: data.returned_on, quantity: given.quantity });
        line.returned_quantity = (line.returned_quantity as number) + (given.quantity as number);
      }
    }
    return ok({ kind: "loan", loan_id: id });
  }

  function applyPlay(
    op: Json,
    refuse: (code: string, message: string) => Verdict,
    ok: (resource: Json) => Verdict,
  ): Verdict {
    const type = op.type as string;
    const [kind, action] = type.split(".") as [string, string];
    const data = (op.data ?? {}) as Json;
    const tableOf = (rows: Json[]): FakeParticipation[] =>
      rows.map((line) => {
        const player = line.player as Json | null | undefined;
        // Lot 8, P6 : une ligne sans `player` est un adversaire non nommé.
        const playerId = !player ? null : player.me === true ? 1 : (resolveRef("player", player) ?? -1);
        const deck = line.deck as Json | null | undefined;
        return {
          player_id: playerId,
          is_me: playerId === 1,
          deck_id: deck ? ((deck.deck_id as number | undefined) ?? resolveDeck(deck)?.id ?? null) : null,
          seat: (line.seat as number | null | undefined) ?? null,
          victory_points: (line.victory_points as number | null | undefined) ?? null,
          game_win: (line.game_win as boolean | null | undefined) ?? null,
          opponent_deck_name: (line.opponent_deck_name as string | null | undefined) ?? null,
          opponent_deck_archetype: (line.opponent_deck_archetype as string | null | undefined) ?? null,
          opponent_clan_id: (line.opponent_clan_id as number | null | undefined) ?? null,
          notes: (line.notes as string | null | undefined) ?? null,
        };
      });
    const link = (id: number) => {
      if (typeof op.client_ref === "string") bound.set(op.client_ref, { kind, id });
      return ok({ kind, [`${kind}_id`]: id });
    };
    const missing = () => refuse("not_found", `${kind} introuvable.`);

    if (kind === "player" || kind === "venue") {
      const list = (kind === "player" ? state.players : state.venues) as Array<FakePlayer & FakeVenue>;
      if (action === "create") {
        if (state.players.some((p) => p.is_me && fold(p.name) === fold(data.name as string)) && kind === "player") {
          return refuse("conflict", "Ce nom est déjà porté par votre joueur Moi.");
        }
        const existing = list.find((item) => fold(item.name) === fold(data.name as string));
        if (existing) return link(existing.id);
        const id = kind === "player" ? nextPlayerId++ : nextVenueId++;
        list.push(
          kind === "player"
            ? ({ id, name: data.name, is_me: false } as FakePlayer & FakeVenue)
            : ({ id, name: data.name, city: data.city ?? null, notes: data.notes ?? null } as FakePlayer & FakeVenue),
        );
        return link(id);
      }
      const id = resolveRef(kind, op[kind] as Json);
      const found = list.find((item) => item.id === id);
      if (!found) return missing();
      if (action === "delete") {
        list.splice(list.indexOf(found), 1);
        return ok({ kind, [`${kind}_id`]: found.id });
      }
      if (data.name !== undefined) {
        if (list.some((item) => item !== found && fold(item.name) === fold(data.name as string))) {
          return refuse("conflict", `Un ${kind === "player" ? "joueur" : "lieu"} nommé '${String(data.name)}' existe déjà.`);
        }
        found.name = data.name as string;
      }
      if (kind === "venue") {
        if (data.city !== undefined) found.city = data.city as string | null;
        if (data.notes !== undefined) found.notes = data.notes as string | null;
      }
      return ok({ kind, [`${kind}_id`]: found.id });
    }

    if (kind === "tournament") {
      if (action === "create") {
        const venueId = data.venue ? resolveRef("venue", data.venue as Json) : null;
        if (data.venue && venueId === null) {
          return refuse("unresolved_client_ref", "Aucun lieu n'a été créé sous cette référence client.");
        }
        const tournament: FakeTournament = {
          id: nextTournamentId++,
          name: data.name as string,
          start_date: data.start_date as string,
          end_date: (data.end_date as string | null | undefined) ?? null,
          venue_id: venueId,
          deck_policy: (data.deck_policy as string | undefined) ?? "mono",
          format: (data.format as string | undefined) ?? "constructed",
          event_tier: (data.event_tier as string | undefined) ?? "standard",
          final_deck_rule: (data.final_deck_rule as string | null | undefined) ?? null,
          round_count: (data.round_count as number | null | undefined) ?? null,
          player_count: (data.player_count as number | null | undefined) ?? null,
          my_ranking: (data.my_ranking as number | null | undefined) ?? null,
          notes: (data.notes as string | null | undefined) ?? null,
          updated_at: tick(),
        };
        state.tournaments.push(tournament);
        return link(tournament.id);
      }
      const id = resolveRef("tournament", op.tournament as Json);
      const found = state.tournaments.find((item) => item.id === id);
      if (!found) return missing();
      if (action === "delete") {
        if (state.games.some((game) => game.tournament_id === found.id)) {
          return refuse("conflict", "Ce tournoi contient des parties.");
        }
        state.tournaments.splice(state.tournaments.indexOf(found), 1);
        return ok({ kind, tournament_id: found.id });
      }
      if (data.deck_policy === "mono" && found.deck_policy === "multi" && data.final_deck_rule === undefined) {
        return refuse("invalid", "La règle du deck de finale n'a pas de sens en mono-deck.");
      }
      for (const field of [
        "name",
        "start_date",
        "end_date",
        "deck_policy",
        "format",
        "event_tier",
        "final_deck_rule",
        "round_count",
        "player_count",
        "my_ranking",
        "notes",
      ]) {
        if (data[field] !== undefined) (found as unknown as Json)[field] = data[field];
      }
      if (data.venue !== undefined) found.venue_id = data.venue ? resolveRef("venue", data.venue as Json) : null;
      found.updated_at = tick();
      return ok({ kind, tournament_id: found.id });
    }

    // game
    if (action === "create") {
      const tournamentId = data.tournament ? resolveRef("tournament", data.tournament as Json) : null;
      if (data.tournament && tournamentId === null) {
        return refuse("unresolved_client_ref", "Aucun tournoi n'a été créé sous cette référence client.");
      }
      const venueId = data.venue ? resolveRef("venue", data.venue as Json) : null;
      const participations = tableOf((data.participations as Json[]) ?? []);
      if (participations.some((line) => line.player_id === -1)) {
        return refuse("unresolved_client_ref", "Aucun joueur n'a été créé sous cette référence client.");
      }
      const roundType = (data.round_type as string | undefined) ?? "casual";
      const roundNumber = (data.round_number as number | null | undefined) ?? null;
      if (
        tournamentId !== null &&
        roundType === "preliminary" &&
        state.games.some(
          (game) => game.tournament_id === tournamentId && game.round_number === roundNumber && game.round_type === "preliminary",
        )
      ) {
        return refuse("conflict", `La ronde ${roundNumber} est déjà saisie pour ce tournoi (sur un autre appareil ?).`);
      }
      const game: FakeGame = {
        id: nextGameId++,
        played_at: new Date(data.played_at as string).toISOString().replace(".000Z", "Z"),
        venue_id: venueId,
        tournament_id: tournamentId,
        round_number: roundNumber,
        round_type: roundType,
        player_count: data.player_count as number,
        notes: (data.notes as string | null | undefined) ?? null,
        updated_at: tick(),
        participations,
      };
      state.games.push(game);
      return link(game.id);
    }
    const id = resolveRef("game", op.game as Json);
    const found = state.games.find((item) => item.id === id);
    if (!found) return missing();
    if (action === "delete") {
      state.games.splice(state.games.indexOf(found), 1);
      return ok({ kind, game_id: found.id });
    }
    if (op.table) {
      const next = tableOf(((op.table as Json).participations as Json[]) ?? []);
      if (next.some((line) => line.player_id === -1)) {
        return refuse("unresolved_client_ref", "Aucun joueur n'a été créé sous cette référence client.");
      }
      found.participations = next;
    }
    for (const field of ["round_number", "round_type", "player_count", "notes"]) {
      if (data[field] !== undefined) (found as unknown as Json)[field] = data[field];
    }
    if (data.played_at !== undefined) {
      found.played_at = new Date(data.played_at as string).toISOString().replace(".000Z", "Z");
    }
    if (data.venue !== undefined) found.venue_id = data.venue ? resolveRef("venue", data.venue as Json) : null;
    if (data.tournament !== undefined) {
      found.tournament_id = data.tournament ? resolveRef("tournament", data.tournament as Json) : null;
    }
    found.updated_at = tick();
    return ok({ kind, game_id: found.id });
  }

  function apply(op: Json): Verdict {
    const base = {
      type: op.type as string,
      client_ref: (op.client_ref as string | undefined) ?? null,
      processed_at: "2026-09-20T12:00:00Z",
    };
    const refuse = (code: string, message: string): Verdict => ({
      ...base,
      outcome: "rejected",
      resource: null,
      error: { code, message },
    });
    const ok = (resource: Json): Verdict => ({
      ...base,
      outcome: "applied",
      resource,
      error: null,
    });
    const data = (op.data ?? {}) as Json;
    if (state.refusedTypes.has(op.type as string)) {
      return refuse("invalid", `type refusé par le serveur factice : ${String(op.type)}`);
    }
    switch (op.type) {
      case "stock.upsert": {
        const language = data.language_code as string;
        const cardSetId = (data.card_set_id as number | undefined) ?? CARD_SET_ID;
        state.stock.set(stockKey(data.card_id, language, cardSetId), {
          card_id: data.card_id as number,
          language_code: language,
          card_set_id: cardSetId,
          quantity_owned: (data.quantity_owned as number | undefined) ?? 0,
          notes: (data.notes as string | null | undefined) ?? null,
        });
        return ok({
          kind: "card_copy",
          card_id: data.card_id,
          language_code: language,
          card_set_id: cardSetId,
        });
      }
      case "scan.confirm":
      case "scan.delete": {
        const at = state.scans.findIndex((scan) => scan.id === op.scan_id);
        if (at >= 0) state.scans.splice(at, 1);
        if (op.type === "scan.delete") return ok({ kind: "scan" });
        const key = stockKey(data.card_id, data.language_code as string, data.card_set_id as number);
        const owned = state.stock.get(key)?.quantity_owned ?? 0;
        state.stock.set(key, {
          card_id: data.card_id as number,
          language_code: data.language_code as string,
          card_set_id: data.card_set_id as number,
          quantity_owned: owned + 1,
          notes: null,
        });
        return ok({ kind: "card_copy", card_id: data.card_id });
      }
      case "deck.create": {
        if (state.decks.some((deck) => deck.client_ref === op.client_ref)) {
          return refuse("conflict", "référence client déjà utilisée");
        }
        const deck = {
          id: nextDeckId++,
          name: data.name as string,
          discriminator: String(1000 + nextDeckId),
          client_ref: op.client_ref as string,
          proxy_allowed: (data.proxy_allowed as boolean | undefined) ?? false,
          archetype: (data.archetype as string | null | undefined) ?? null,
          archived_at: null,
          // Lot 17 (P11) : le serveur ignore le `status` d'une opération, il le calcule.
          status: "draft" as "draft" | "active",
          notes: (data.notes as string | null | undefined) ?? null,
          vdb_deck_id: (data.vdb_deck_id as string | null | undefined) ?? null,
        };
        state.decks.push(deck);
        return ok({ kind: "deck", deck_id: deck.id });
      }
      case "deck.update": {
        const deck = resolveDeck(op.deck as Json);
        if (!deck) return refuse("unresolved_client_ref", "deck introuvable");
        if (deck.archived_at !== null && data.archived !== false) {
          return refuse("conflict", "deck archivé");
        }
        if (data.name !== undefined) deck.name = data.name as string;
        if (data.notes !== undefined) deck.notes = data.notes as string | null;
        if (
          data.proxy_allowed === false &&
          state.deckCards.some((line) => line.deck_id === deck.id && line.proxy_quantity > 0)
        ) {
          return refuse("conflict", "une ligne du deck porte encore un proxy");
        }
        if (data.proxy_allowed !== undefined) deck.proxy_allowed = data.proxy_allowed as boolean;
        if (data.archived !== undefined) {
          deck.archived_at = data.archived ? (deck.archived_at ?? "2026-09-20T12:00:00Z") : null;
        }
        return ok({ kind: "deck", deck_id: deck.id });
      }
      case "deck_card.delete": {
        const deck = resolveDeck(op.deck as Json);
        if (!deck) return refuse("unresolved_client_ref", "deck introuvable");
        const before = state.deckCards.length;
        state.deckCards = state.deckCards.filter(
          (line) =>
            !(
              line.deck_id === deck.id &&
              line.card_id === op.card_id &&
              line.language_code === op.language_code &&
              line.card_set_id === op.card_set_id
            ),
        );
        if (state.deckCards.length === before) return refuse("not_found", "ligne introuvable");
        return ok({
          kind: "deck_card",
          deck_id: deck.id,
          card_id: op.card_id,
          language_code: op.language_code,
          card_set_id: op.card_set_id,
        });
      }
      case "deck_card.reprint": {
        // Lot 18 : un delta d'un bloc, comme le serveur (contrôles dans l'ordre de C5, réduits).
        const deck = resolveDeck(op.deck as Json);
        if (!deck) return refuse("unresolved_client_ref", "deck introuvable");
        if (deck.archived_at !== null) return refuse("conflict", "deck archivé");
        const toLanguage = String(data.language_code).toUpperCase();
        const toSet = data.card_set_id as number;
        if (toLanguage === op.language_code && toSet === op.card_set_id) return refuse("invalid", "même impression");
        const from = state.deckCards.find(
          (line) =>
            line.deck_id === deck.id &&
            line.card_id === op.card_id &&
            line.language_code === op.language_code &&
            line.card_set_id === op.card_set_id,
        );
        if (!from) return refuse("not_found", "ligne introuvable");
        const proxies = (data.proxy_quantity as number | undefined) ?? 0;
        const real = (data.real_quantity as number | undefined) ?? 0;
        if (proxies > from.proxy_quantity || real > from.quantity - from.proxy_quantity) {
          return refuse("conflict", "la ligne ne tient plus cette part");
        }
        if (proxies > 0 && !deck.proxy_allowed) return refuse("conflict", "proxies non autorisés par le deck");
        if (real > 0) {
          const owned = state.stock.get(stockKey(op.card_id, toLanguage, toSet))?.quantity_owned ?? 0;
          const allocated = state.deckCards
            .filter((line) => line.card_id === op.card_id && line.language_code === toLanguage && line.card_set_id === toSet)
            .reduce((sum, line) => sum + line.quantity - line.proxy_quantity, 0);
          if (owned - allocated < real) return refuse("conflict", "exemplaires insuffisants");
        }
        from.quantity -= proxies + real;
        from.proxy_quantity -= proxies;
        if (from.quantity === 0) state.deckCards.splice(state.deckCards.indexOf(from), 1);
        const into = state.deckCards.find(
          (line) =>
            line.deck_id === deck.id && line.card_id === op.card_id && line.language_code === toLanguage && line.card_set_id === toSet,
        );
        if (into) {
          into.quantity += proxies + real;
          into.proxy_quantity += proxies;
        } else {
          state.deckCards.push({
            deck_id: deck.id,
            card_id: op.card_id as number,
            language_code: toLanguage,
            card_set_id: toSet,
            quantity: proxies + real,
            proxy_quantity: proxies,
          });
        }
        return ok({ kind: "deck_card", deck_id: deck.id, card_id: op.card_id, language_code: toLanguage, card_set_id: toSet });
      }
      case "deck_card.upsert": {
        const deck = resolveDeck(op.deck as Json);
        if (!deck) return refuse("unresolved_client_ref", "deck introuvable");
        if (deck.archived_at !== null) return refuse("conflict", "deck archivé");
        const cardSetId = (data.card_set_id as number | undefined) ?? CARD_SET_ID;
        const stockId = stockKey(data.card_id, data.language_code, cardSetId);
        const owned = state.stock.get(stockId);
        const real = (data.quantity as number) - ((data.proxy_quantity as number | undefined) ?? 0);
        // Lot 4b : `acquired_quantity` est un delta borné par les exemplaires
        // réels que l'écriture ajoute à la ligne (ligne neuve : depuis 0).
        const acquired = (data.acquired_quantity as number | undefined) ?? 0;
        const previous = state.deckCards.find(
          (line) =>
            line.deck_id === deck.id &&
            line.card_id === data.card_id &&
            line.language_code === data.language_code &&
            line.card_set_id === cardSetId,
        );
        const added = real - (previous ? previous.quantity - previous.proxy_quantity : 0);
        if (acquired > 0 && acquired > added) {
          return refuse("invalid", "acquired_quantity au-delà des exemplaires ajoutés à la ligne");
        }
        const proxies = (data.proxy_quantity as number | undefined) ?? 0;
        if (proxies > 0 && !deck.proxy_allowed) {
          return refuse("conflict", "proxies non autorisés par le deck");
        }
        // Une ligne tout en proxy ne demande rien à la collection (f3a91c47b2de).
        if (real > 0 && !owned && acquired === 0) {
          return refuse("conflict", "exemplaires insuffisants");
        }
        if ((owned?.quantity_owned ?? 0) + acquired < real) {
          return refuse("conflict", "exemplaires insuffisants");
        }
        if (acquired > 0) {
          state.stock.set(stockId, {
            card_id: data.card_id as number,
            language_code: data.language_code as string,
            card_set_id: cardSetId,
            quantity_owned: (owned?.quantity_owned ?? 0) + acquired,
            notes: owned?.notes ?? null,
          });
        }
        state.deckCards = state.deckCards.filter(
          (line) =>
            !(
              line.deck_id === deck.id &&
              line.card_id === data.card_id &&
              line.language_code === data.language_code &&
              line.card_set_id === cardSetId
            ),
        );
        state.deckCards.push({
          deck_id: deck.id,
          card_id: data.card_id as number,
          language_code: data.language_code as string,
          card_set_id: cardSetId,
          quantity: data.quantity as number,
          proxy_quantity: (data.proxy_quantity as number | undefined) ?? 0,
        });
        return ok({
          kind: "deck_card",
          deck_id: deck.id,
          card_id: data.card_id,
          language_code: data.language_code,
          card_set_id: cardSetId,
        });
      }
      case "bundle.deposit": {
        state.depositsApplied += 1;
        const key = stockKey(1, data.language_code, CARD_SET_ID);
        const existing = state.stock.get(key);
        state.stock.set(key, {
          card_id: 1,
          language_code: data.language_code as string,
          card_set_id: CARD_SET_ID,
          quantity_owned: (existing?.quantity_owned ?? 0) + 3 * ((data.count as number | undefined) ?? 1),
          notes: existing?.notes ?? null,
        });
        return ok({ kind: "bundle", bundle_id: op.bundle_id });
      }
      case "inventory.create": {
        // Upsert par nom (casse et accents ignorés), comme le serveur ; « Non rangé » est refusé.
        const name = String(data.name);
        const existing = state.inventories.find((row) => fold(String(row.name)) === fold(name));
        if (existing?.kind === "unsorted") return refuse("conflict", "Nom réservé à « Non rangé ».");
        const id = (existing?.id as number | undefined) ?? Math.max(...state.inventories.map((row) => row.id as number)) + 1;
        if (!existing) {
          state.inventories.push({
            id,
            name,
            kind: data.kind,
            icon: data.icon ?? "notebook",
            color: data.color ?? "violet",
            notes: data.notes ?? null,
            entry_count: 0,
            copy_count: 0,
            deck_count: 0,
            created_at: "2026-11-30T00:00:00Z",
            updated_at: "2026-11-30T00:00:00Z",
          });
        }
        if (typeof op.client_ref === "string") bound.set(op.client_ref, { kind: "inventory", id });
        return ok({ kind: "inventory", inventory_id: id });
      }
      case "loan.create":
      case "loan.update":
      case "loan.return":
      case "loan.delete":
        return applyLoan(op, refuse, ok);
      case "tutorial.record": {
        // Lot 19, A4 et A6 : le plus avancé l'emporte, plafond sur une clé nouvelle seulement.
        const key = op.tutorial_key as string;
        const incoming = (data.status as FakeTutorialProgress["status"]) ?? "dismissed";
        const current = state.tutorials.get(key);
        if (!current && state.tutorials.size >= state.tutorialLimit) {
          return refuse("conflict", "Le compte a déjà atteint son plafond de tutoriels.");
        }
        if (!current) {
          state.tutorials.set(key, { tutorial_key: key, status: incoming, created_at: tick(), updated_at: tick() });
        } else if (incoming === "completed" && current.status === "dismissed") {
          current.status = "completed";
          current.updated_at = tick();
        }
        return ok({ kind: "tutorial" });
      }
      case "player.create":
      case "venue.create":
      case "tournament.create":
      case "game.create":
      case "player.update":
      case "player.delete":
      case "venue.update":
      case "venue.delete":
      case "tournament.update":
      case "tournament.delete":
      case "game.update":
      case "game.delete":
        return applyPlay(op, refuse, ok);
      default:
        return refuse("invalid", `type non géré par le serveur factice : ${String(op.type)}`);
    }
  }

  function handleSync(body: { operations: Json[] }): Response {
    const results = body.operations.map((op) => {
      const id = op.operation_id as string;
      const known = state.journal.get(id);
      let verdict: Verdict;
      let outcome: string;
      if (known) {
        if (known.fingerprint !== fingerprint(op)) {
          verdict = {
            ...known.verdict,
            outcome: "rejected",
            resource: null,
            error: { code: "mismatched_replay", message: "même clé, autre corps" },
          };
          outcome = "rejected";
        } else {
          verdict = known.verdict;
          outcome = "replayed";
        }
      } else {
        verdict = apply(op);
        state.journal.set(id, { fingerprint: fingerprint(op), verdict });
        outcome = verdict.outcome;
      }
      const resource = verdict.resource
        ? {
            deck_id: null,
            card_id: null,
            language_code: null,
            card_set_id: null,
            bundle_id: null,
            player_id: null,
            venue_id: null,
            tournament_id: null,
            game_id: null,
            loan_id: null,
            ...verdict.resource,
          }
        : null;
      return { operation_id: id, ...verdict, outcome, resource };
    });
    const count = (name: string) => results.filter((r) => r.outcome === name).length;
    return json({
      batch_id: "00000000-0000-4000-8000-00000000ba7c",
      synced_at: "2026-09-20T12:00:00Z",
      applied: count("applied"),
      replayed: count("replayed"),
      rejected: count("rejected"),
      results,
    });
  }

  const cardSummary = (id: number) => {
    const card = state.catalog.find((item) => item.id === id) ?? searchItem({ ...CARDS.find((item) => item.id === id)! });
    const { id: cardId, vekn_id, name, category, clan, capacity, group_code, advanced, image_url } = card;
    return { id: cardId, vekn_id, name, category, clan, capacity, group_code, advanced, image_url };
  };

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const method = request.method;
    const body = method === "GET" ? undefined : await request.json();
    state.requests.push({ method, path: url.pathname, body });

    if (method === "POST" && url.pathname === "/sync") {
      if (next.networkFailure) {
        next.networkFailure = false;
        throw new TypeError("Failed to fetch");
      }
      if (next.status) {
        const status = next.status;
        next.status = null;
        return json({ detail: status === 503 ? "écriture en cours" : "erreur" }, status);
      }
      const response = handleSync(body as { operations: Json[] });
      if (next.loseResponse) {
        next.loseResponse = false;
        throw new TypeError("Failed to fetch");
      }
      return response;
    }

    const sentScan = method === "PUT" && /^\/scans\/([^/]+)$/.exec(url.pathname);
    if (sentScan) {
      const refused = state.scanAnswers.shift();
      if (refused) return json({ detail: "refused", code: refused.code }, refused.status);
      const { taken_at, card_ids = [], card_set_id = null, set_sure = false, language_code = null } = body as Json;
      const scan = { id: sentScan[1], taken_at, expires_at: taken_at, card_ids, card_set_id, set_sure, language_code, kept_if_corrected: state.scanKept };
      state.scans = [...state.scans.filter((other) => other.id !== scan.id), scan];
      return json(scan);
    }

    if (method === "GET") {
      if (next.getStatus && (next.getStatusOn === null || next.getStatusOn === url.pathname)) {
        return json({ detail: "erreur" }, next.getStatus);
      }
      const limit = Number(url.searchParams.get("limit") ?? 50);
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const page = <T,>(items: T[]) => items.slice(offset, offset + limit);
      if (url.pathname === "/langues") {
        return json(state.languages.map((code, i) => ({ code, label: code, sort_order: i })));
      }
      if (url.pathname === "/extensions") return json(CARD_SETS);
      if (url.pathname === "/inventaires") return json(state.inventories);
      if (url.pathname === "/prets") return json(state.loans);
      if (url.pathname === "/scans") return json(state.scans);
      if (url.pathname === "/moi/tutoriels") {
        return json([...state.tutorials.values()].sort((a, b) => a.tutorial_key.localeCompare(b.tutorial_key)));
      }
      if (url.pathname === "/cartes/version") return json({ version: state.catalogVersion });
      if (url.pathname === "/cartes") {
        if (next.catalogGate) await next.catalogGate;
        return json(page(state.legacyCatalog ? state.catalog.map(legacyListItem) : state.catalog));
      }
      if (url.pathname === "/stock") {
        return json(
          page(
            [...state.stock.values()].map((entry) => ({
              inventory_id: UNSORTED_ID,
              ...entry,
              card: cardSummary(entry.card_id),
            })),
          ),
        );
      }
      const summaryOf = (game: FakeGame): Json => {
        const line = game.participations.find((p) => p.is_me);
        return {
          deck_id: line?.deck_id ?? null,
          deck_version_id: line?.deck_version_id ?? null,
          deck_version_number: line?.deck_version_number ?? null,
          seat: line?.seat ?? null,
          victory_points: line?.victory_points ?? null,
          game_win: line?.game_win ?? null,
        };
      };
      const gameRead = (game: FakeGame): Json => ({
        id: game.id,
        played_at: game.played_at,
        venue_id: game.venue_id,
        tournament_id: game.tournament_id,
        tournament_name: state.tournaments.find((t) => t.id === game.tournament_id)?.name ?? null,
        round_number: game.round_number,
        round_type: game.round_type,
        player_count: game.player_count,
        me: summaryOf(game),
        notes: game.notes,
        created_at: "2026-09-20T12:00:00Z",
        updated_at: game.updated_at,
      });
      const tournamentRead = (tournament: FakeTournament): Json => {
        const own = state.games.filter((g) => g.tournament_id === tournament.id);
        const prelim = own.filter((g) => g.round_type === "preliminary");
        const final = own.find((g) => g.round_type === "final");
        const mine = (g: FakeGame) => g.participations.find((p) => p.is_me);
        return {
          ...tournament,
          my_summary: {
            preliminary_game_wins: prelim.filter((g) => mine(g)?.game_win === true).length,
            preliminary_victory_points: prelim.reduce((sum, g) => sum + (mine(g)?.victory_points ?? 0), 0),
            rounds_played: prelim.length,
            final_victory_points: final ? (mine(final)?.victory_points ?? 0) : null,
            final_game_win: final ? mine(final)?.game_win === true : null,
          },
          created_at: "2026-09-20T12:00:00Z",
        };
      };
      if (url.pathname === "/joueurs") {
        return json(
          state.players.map((p) => ({
            ...p,
            game_count: state.games.filter((g) => g.participations.some((l) => l.player_id === p.id)).length,
          })),
        );
      }
      if (url.pathname === "/lieux") {
        return json(
          state.venues.map((v) => ({
            ...v,
            game_count: state.games.filter((g) => g.venue_id === v.id).length,
            tournament_count: state.tournaments.filter((t) => t.venue_id === v.id).length,
          })),
        );
      }
      if (url.pathname === "/tournois") return json(state.tournaments.map(tournamentRead));
      const tournamentMatch = url.pathname.match(/^\/tournois\/(\d+)$/);
      if (tournamentMatch) {
        const tournament = state.tournaments.find((t) => t.id === Number(tournamentMatch[1]));
        if (!tournament) return json({ detail: "introuvable" }, 404);
        return json({
          ...tournamentRead(tournament),
          games: state.games.filter((g) => g.tournament_id === tournament.id).map(gameRead),
          admissible_final_decks: state.admissible.get(tournament.id) ?? null,
          deck_versions: state.tournamentDeckVersions.get(tournament.id) ?? [],
          report: state.reports.get(tournament.id)?.read ?? null,
        });
      }
      const reportVersionMatch = url.pathname.match(/^\/tournois\/(\d+)\/compte-rendu\/versions\/(\d+)$/);
      if (reportVersionMatch) {
        const report = state.reports.get(Number(reportVersionMatch[1]));
        const number = Number(reportVersionMatch[2]);
        const snapshot = report?.snapshots.get(number);
        const summary = report?.read.versions.find((version) => version.number === number);
        if (!snapshot || !summary) return json({ detail: "introuvable" }, 404);
        return json({ number, created_at: summary.created_at, snapshot });
      }
      if (url.pathname === "/parties") return json(state.games.map(gameRead));
      const gameMatch = url.pathname.match(/^\/parties\/(\d+)$/);
      if (gameMatch) {
        const game = state.games.find((g) => g.id === Number(gameMatch[1]));
        if (!game) return json({ detail: "introuvable" }, 404);
        return json({
          ...gameRead(game),
          participations: game.participations.map((line, index) => ({
            id: index + 1,
            game_id: game.id,
            deck_version_id: null,
            deck_version_number: null,
            opponent_deck_name: null,
            opponent_deck_archetype: null,
            opponent_clan_id: null,
            ...line,
          })),
        });
      }
      const deckRead = (deck: FakeServer["state"]["decks"][number]) => ({
        id: deck.id,
        name: deck.name,
        discriminator: deck.discriminator,
        created_on: null,
        status: deck.status ?? "draft",
        archetype: deck.archetype ?? null,
        notes: deck.notes ?? null,
        proxy_allowed: deck.proxy_allowed,
        archived_at: deck.archived_at,
        vdb_deck_id: deck.vdb_deck_id ?? null,
        deleted_at: null,
        created_at: "2026-09-20T12:00:00Z",
        updated_at: "2026-09-20T12:00:00Z",
      });
      if (url.pathname === "/decks") return json(state.decks.map(deckRead));
      const versionsMatch = url.pathname.match(/^\/decks\/(\d+)\/versions$/);
      if (versionsMatch) {
        const deckId = Number(versionsMatch[1]);
        if (!state.decks.some((item) => item.id === deckId)) return json({ detail: "introuvable" }, 404);
        return json(
          state.deckVersions.filter((version) => version.deck_id === deckId).sort((a, b) => a.number - b.number),
        );
      }
      const match = url.pathname.match(/^\/decks\/(\d+)$/);
      if (match) {
        const deck = state.decks.find((item) => item.id === Number(match[1]));
        if (!deck) return json({ detail: "introuvable" }, 404);
        return json({
          ...deckRead(deck),
          cards: state.deckCards
            .filter((line) => line.deck_id === deck.id)
            .map((line) => ({ ...line, card: cardSummary(line.card_id) })),
        });
      }
    }
    return json({ detail: `route non prévue : ${method} ${url.pathname}` }, 404);
  }

  const client = createClient<paths>({
    baseUrl: "http://api.test",
    fetch: (request: Request) => handle(request),
  });

  return {
    client,
    state,
    next,
    addBulkStock(count) {
      for (let i = 0; i < count; i++) {
        state.stock.set(stockKey(1, `L${i}`, CARD_SET_ID), {
          card_id: 1,
          language_code: `L${i}`,
          card_set_id: CARD_SET_ID,
          quantity_owned: 1,
          notes: null,
        });
      }
    },
  };
}
