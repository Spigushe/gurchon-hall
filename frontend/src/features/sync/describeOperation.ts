import { assertNever } from "../../offline/core";
import { ONBOARDING_HIDDEN_KEY, TUTORIAL_TITLES, UNSORTED_INVENTORY_LABEL, type VtesOperation } from "../../offline/vtes";
import { formatDayMonth } from "../../labels";
import { formatDate, hasMessage, LOCALE_NAMES, t } from "../../i18n";

/**
 * Libellé, dans la langue active, d'une opération de la file. Fonction pure : tout ce qu'il
 * faut savoir du monde (noms de cartes, de decks, de joueurs…) passe par le
 * contexte, que `useOperationLabels` construit à partir des lectures locales.
 */

type DeckRef = { deck_id?: number | null; client_ref?: string | null };
type PlayerRef = { player_id?: number | null; client_ref?: string | null };
type VenueRef = { venue_id?: number | null; client_ref?: string | null };
type TournamentRef = { tournament_id?: number | null; client_ref?: string | null };
type GameRef = { game_id?: number | null; client_ref?: string | null };
type InventoryRef = { inventory_id?: number | null; client_ref?: string | null };
type LoanRef = { loan_id?: number | null; client_ref?: string | null };

export interface DescribeContext {
  card(id: number): string;
  set(id: number): string;
  /** Groupe nominal complet, « deck » compris (« deck « Banu » »). */
  deck(ref: DeckRef): string;
  /** Idem : « joueur « Marc » », « lieu « Club » », « tournoi « X » », « partie du 24/10, ronde 2 ». */
  player(ref: PlayerRef): string;
  venue(ref: VenueRef): string;
  tournament(ref: TournamentRef): string;
  game(ref: GameRef): string;
  /** Idem : « rangement « Classeur Échanges » » (Lot 14), « rangement « Non rangé » » pour le rangement réservé. */
  inventory(ref: InventoryRef): string;
  /** Idem : « prêt du 17/12, joueur « Marc » », « emprunt du 17/12, joueur « Marc » » (Lot 14b). */
  loan(ref: LoanRef): string;
}

export const quote = (name: string) => t("sync.quoted", { name });

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

type GameSummary = {
  played_at: string;
  round_type?: "casual" | "preliminary" | "final";
  round_number?: number | null;
};

/** The game as named inside a sentence: « partie du 24/10, ronde 2 », « …, finale ». */
export function gameRef(game: GameSummary): string {
  const day = formatDayMonth(game.played_at);
  if (game.round_type === "final") return t("sync.gameOnFinal", { day });
  if (game.round_type !== "preliminary") return t("sync.gameOn", { day });
  return game.round_number != null
    ? t("sync.gameOnRound", { day, number: game.round_number })
    : t("sync.gameOnSomeRound", { day });
}

/** « Partie du 24/10, ronde 2 », « …, finale », « Partie du 24/10 » (amicale). */
export function gameLabel(game: GameSummary): string {
  return sentence(gameRef(game));
}

type OperationOf<T extends VtesOperation["type"]> = Extract<VtesOperation, { type: T }>;
type Describers = { [T in VtesOperation["type"]]: (operation: OperationOf<T>, ctx: DescribeContext) => string };

/** « Deck « Banu » : archivage, renommage en « X » », ou « … : modification » sans détail. */
const changeSummary = (subject: string, changes: string[]) =>
  t("sync.changeSummary", { subject: sentence(subject), changes: changes.join(", ") || t("sync.changed") });

/** « 2 proxies », « 1 exemplaire », « 1 exemplaire et 2 proxies » : les parts d'un changement d'impression. */
function reprintParts(data: OperationOf<"deck_card.reprint">["data"]): string {
  const parts: string[] = [];
  if ((data.real_quantity ?? 0) > 0) parts.push(t("sync.copies", { count: data.real_quantity ?? 0 }));
  if ((data.proxy_quantity ?? 0) > 0) parts.push(t("sync.proxies", { count: data.proxy_quantity ?? 0 }));
  return parts.length === 2 ? t("sync.and", { first: parts[0], second: parts[1] }) : parts.join("");
}

const withProxyNote = (text: string, proxyQuantity: number) =>
  proxyQuantity > 0 ? t("sync.withProxyNote", { sentence: text, count: proxyQuantity }) : text;

function deckChanges(data: OperationOf<"deck.update">["data"]): string[] {
  const changes: string[] = [];
  if (data.archived === true) changes.push(t("sync.changeArchived"));
  if (data.archived === false) changes.push(t("sync.changeUnarchived"));
  if (data.status !== undefined) changes.push(t("sync.changeStatus"));
  if (data.name !== undefined) changes.push(t("sync.changeRename", { name: quote(data.name) }));
  if (data.proxy_allowed === true) changes.push(t("sync.changeProxiesAllowed"));
  if (data.proxy_allowed === false) changes.push(t("sync.changeProxiesForbidden"));
  if (data.archetype !== undefined || data.notes !== undefined) changes.push(t("sync.changeInformation"));
  return changes;
}

function venueChanges(data: OperationOf<"venue.update">["data"]): string[] {
  const changes: string[] = [];
  if (data.name !== undefined) changes.push(t("sync.changeRename", { name: quote(data.name) }));
  if (data.city !== undefined) changes.push(t("sync.changeCity"));
  if (data.notes !== undefined) changes.push(t("sync.changeNotes"));
  return changes;
}

function tournamentChanges(data: OperationOf<"tournament.update">["data"]): string[] {
  const changes: string[] = [];
  if (data.name !== undefined) changes.push(t("sync.changeRename", { name: quote(data.name) }));
  if (data.deck_policy === "mono") changes.push(t("sync.changeToMono"));
  if (data.deck_policy === "multi") changes.push(t("sync.changeToMulti"));
  if (data.final_deck_rule !== undefined && data.deck_policy === undefined) {
    changes.push(t("sync.changeFinalRule"));
  }
  if (data.event_tier !== undefined) changes.push(t("sync.changeTier"));
  if (data.round_count !== undefined) changes.push(t("sync.changeRoundCount"));
  if (data.player_count !== undefined) changes.push(t("sync.changePlayerCount"));
  if (data.my_ranking !== undefined) changes.push(t("sync.changeRanking"));
  if (data.start_date !== undefined || data.end_date !== undefined) changes.push(t("sync.changeDates"));
  if (data.venue !== undefined) changes.push(t("sync.changeVenue"));
  if (data.format !== undefined || data.notes !== undefined) changes.push(t("sync.changeInformation"));
  return changes;
}

function inventoryChanges(data: OperationOf<"inventory.update">["data"]): string[] {
  const changes: string[] = [];
  if (data.name !== undefined) changes.push(t("sync.changeRename", { name: quote(data.name) }));
  if (data.kind !== undefined) changes.push(t("sync.changeKind"));
  if (data.icon !== undefined || data.color !== undefined) changes.push(t("sync.changeSymbol"));
  if (data.notes !== undefined) changes.push(t("sync.changeNotes"));
  return changes;
}

/** « , dans le rangement « Classeur » » : rien quand l'opération vise « Non rangé » par défaut (omission). */
const withStorage = (text: string, ref: InventoryRef | null | undefined, ctx: DescribeContext) =>
  ref ? t("sync.inStorage", { sentence: text, storage: ctx.inventory(ref) }) : text;

/** « 17/12 » : jour et mois d'un jour de calendrier `AAAA-MM-JJ`, sans passer par le fuseau. */
const dayMonth = (day: string) => {
  const [year, month, date] = day.split("-");
  if (!month || !date) return day;
  return formatDate(new Date(Number(year), Number(month) - 1, Number(date)), { day: "2-digit", month: "2-digit" });
};

/** « 3 exemplaires » : la somme des quantités des lignes d'un prêt ou d'un retour. */
const copies = (lines: ReadonlyArray<{ quantity: number }>) =>
  t("sync.copies", { count: lines.reduce((total, line) => total + line.quantity, 0) });

const loanRef = (direction: string, lentOn: string) =>
  t(direction === "in" ? "sync.loanInOn" : "sync.loanOutOn", { day: dayMonth(lentOn) });

/** « prêt du 17/12, joueur « Marc » » : un prêt ou un emprunt connu du miroir, avec la personne si on la retrouve. */
export function loanLabel(loan: { direction: string; lentOn: string }, person?: string): string {
  const label = loanRef(loan.direction, loan.lentOn);
  if (!person) return label;
  return t("sync.loanWithPerson", { loan: label, person: t("sync.playerRef", { name: quote(person) }) });
}

/** Un prêt encore en file (sa création attend, ou a été refusée) : la personne est déjà dite par le contexte. */
export function queuedLoanLabel(data: { direction: string; lent_on: string }, person: string): string {
  return t("sync.loanWithPerson", { loan: loanRef(data.direction, data.lent_on), person });
}

/** Ni le miroir ni la file ne connaissent le prêt : son numéro, ou une phrase sans numéro. */
export function unknownLoanLabel(ref: LoanRef): string {
  return ref.loan_id != null ? t("sync.loanNumber", { id: ref.loan_id }) : t("sync.loanMissing");
}

/**
 * Les decks que les lignes d'un prêt nomment, sans doublon, dans l'ordre : « deck « Banu » »,
 * « deck « Banu » et le deck « Nosferatu » ». Un emprunt y sert un deck (D19), un prêt en est tiré
 * (D12). Vide quand aucune ligne n'en nomme.
 */
function namedDecks(lines: ReadonlyArray<{ deck?: DeckRef | null }>, ctx: DescribeContext): string {
  const names = new Set<string>();
  for (const line of lines) if (line.deck) names.add(ctx.deck(line.deck));
  return [...names].reduce((first, next) => (first ? t("sync.decksJoin", { first, next }) : next), "");
}

function loanChanges(data: OperationOf<"loan.update">["data"], ctx: DescribeContext): string[] {
  const changes: string[] = [];
  if (data.player !== undefined) changes.push(t("sync.changePerson"));
  if (data.lent_on !== undefined) changes.push(t("sync.changeLentOn"));
  if (data.due_on !== undefined) changes.push(t("sync.changeDueOn"));
  if (data.lines !== undefined) {
    const decks = namedDecks(data.lines, ctx);
    changes.push(decks ? t("sync.changeCardsFromDecks", { decks }) : t("sync.changeCards"));
  }
  if (data.notes !== undefined) changes.push(t("sync.changeNotes"));
  return changes;
}

function gameChanges(operation: OperationOf<"game.update">): string[] {
  const changes: string[] = [];
  if (operation.table) changes.push(t("sync.changeTable"));
  const data = operation.data;
  if (data) {
    if (data.round_number !== undefined || data.round_type !== undefined) changes.push(t("sync.changeRound"));
    if (data.tournament !== undefined) changes.push(t("sync.changeTournament"));
    if (data.venue !== undefined) changes.push(t("sync.changeVenue"));
    if (data.played_at !== undefined) changes.push(t("sync.changeDate"));
    if (data.player_count !== undefined) changes.push(t("sync.changePlayerCount"));
    if (data.notes !== undefined) changes.push(t("sync.changeNotes"));
  }
  return changes;
}

/**
 * Un libellé par type d'opération. Le type `Describers` exige une entrée pour
 * chaque type : un type ajouté à `VtesOperation` sans libellé ne compile pas,
 * comme le faisait l'ancien `switch` avec `assertNever`.
 */
const DESCRIBERS: Describers = {
  "account.set_locale": ({ data }) => t("sync.localeChange", { language: LOCALE_NAMES[data.locale] }),
  "account.set_card_language": ({ data }) => {
    const name = `stock.language${data.language_code}`;
    return t("sync.cardLanguageChange", { language: hasMessage(name) ? t(name) : data.language_code });
  },
  "account.set_scan_sharing": ({ data }) => t(data.enabled ? "sync.scanSharingOn" : "sync.scanSharingOff"),
  "scan.confirm": ({ data }, ctx) => {
    const line = t("sync.scanConfirm", {
      card: ctx.card(data.card_id),
      language: data.language_code,
      set: ctx.set(data.card_set_id),
    });
    return withStorage(line, data.inventory, ctx);
  },
  "scan.delete": () => t("sync.scanDelete"),
  "stock.upsert": (op, ctx) => {
    const { card_id, language_code, card_set_id, quantity_owned = 0 } = op.data;
    const line = t("sync.stockUpsert", {
      card: ctx.card(card_id),
      language: language_code,
      set: ctx.set(card_set_id),
      copies: t("sync.copies", { count: quantity_owned }),
    });
    return withStorage(line, op.data.inventory, ctx);
  },
  "stock.delete": (op, ctx) => {
    const line = t("sync.stockDelete", { card: ctx.card(op.card_id), language: op.language_code, set: ctx.set(op.card_set_id) });
    return withStorage(line, op.inventory, ctx);
  },
  "stock.transfer": ({ data }, ctx) =>
    t("sync.stockTransfer", {
      quantity: data.quantity,
      card: ctx.card(data.card_id),
      language: data.language_code,
      set: ctx.set(data.card_set_id),
      source: ctx.inventory(data.source),
      destination: ctx.inventory(data.destination),
    }),
  "deck.create": ({ data }) =>
    t(data.proxy_allowed ? "sync.deckCreateProxies" : "sync.deckCreate", { name: quote(data.name) }),
  "deck.update": (op, ctx) => changeSummary(ctx.deck(op.deck), deckChanges(op.data)),
  "deck.delete": (op, ctx) => t("sync.deckDelete", { deck: ctx.deck(op.deck) }),
  "deck_card.upsert": (op, ctx) => {
    const { card_id, language_code, card_set_id, quantity, proxy_quantity = 0 } = op.data;
    const line = t("sync.deckCard", {
      deck: sentence(ctx.deck(op.deck)),
      quantity,
      card: ctx.card(card_id),
      language: language_code,
      set: ctx.set(card_set_id),
    });
    return withProxyNote(line, proxy_quantity);
  },
  "deck_card.delete": (op, ctx) =>
    t("sync.deckCardDelete", {
      deck: sentence(ctx.deck(op.deck)),
      card: ctx.card(op.card_id),
      language: op.language_code,
      set: ctx.set(op.card_set_id),
    }),
  "deck_card.reprint": (op, ctx) =>
    t("sync.reprint", {
      deck: sentence(ctx.deck(op.deck)),
      card: ctx.card(op.card_id),
      parts: reprintParts(op.data),
      language: op.language_code,
      set: ctx.set(op.card_set_id),
      toLanguage: op.data.language_code,
      toSet: ctx.set(op.data.card_set_id),
    }),
  "bundle.deposit": (op, ctx) => {
    const line = t("sync.bundleDeposit", {
      id: op.bundle_id,
      language: op.data.language_code,
      copies: t("sync.copies", { count: op.data.count ?? 1 }),
    });
    return withStorage(line, op.data.inventory, ctx);
  },

  "inventory.create": ({ data }) => t("sync.inventoryCreate", { name: quote(data.name) }),
  "inventory.update": (op, ctx) => changeSummary(ctx.inventory(op.inventory), inventoryChanges(op.data)),
  "inventory.delete": (op, ctx) =>
    t("sync.inventoryDelete", { storage: ctx.inventory(op.inventory), unsorted: quote(UNSORTED_INVENTORY_LABEL) }),

  "player.create": ({ data }) => t("sync.playerCreate", { name: quote(data.name) }),
  "player.update": (op, ctx) =>
    changeSummary(
      ctx.player(op.player),
      op.data.name !== undefined ? [t("sync.changeRename", { name: quote(op.data.name) })] : [],
    ),
  "player.delete": (op, ctx) => t("sync.playerDelete", { player: ctx.player(op.player) }),

  "venue.create": ({ data }) => t("sync.venueCreate", { name: quote(data.name) }),
  "venue.update": (op, ctx) => changeSummary(ctx.venue(op.venue), venueChanges(op.data)),
  "venue.delete": (op, ctx) => t("sync.venueDelete", { venue: ctx.venue(op.venue) }),

  "tournament.create": ({ data }) => t("sync.tournamentCreate", { name: quote(data.name) }),
  "tournament.update": (op, ctx) => changeSummary(ctx.tournament(op.tournament), tournamentChanges(op.data)),
  "tournament.delete": (op, ctx) => t("sync.tournamentDelete", { tournament: ctx.tournament(op.tournament) }),

  "loan.create": ({ data }, ctx) => {
    const decks = namedDecks(data.lines, ctx);
    const incoming = data.direction === "in";
    const line = t(incoming ? "sync.loanCreateIn" : "sync.loanCreateOut", {
      day: dayMonth(data.lent_on),
      copies: copies(data.lines),
      player: ctx.player(data.player),
    });
    // Un emprunt sert le deck (D19), un prêt en est tiré (D12).
    return decks ? t(incoming ? "sync.loanForDeck" : "sync.loanFromDeck", { sentence: line, decks }) : line;
  },
  "loan.update": (op, ctx) => changeSummary(ctx.loan(op.loan), loanChanges(op.data, ctx)),
  "loan.return": (op, ctx) => {
    const decks = namedDecks(op.data.lines, ctx);
    const line = t("sync.loanReturn", {
      loan: sentence(ctx.loan(op.loan)),
      copies: copies(op.data.lines),
      day: dayMonth(op.data.returned_on),
    });
    return decks ? t("sync.loanFromDeck", { sentence: line, decks }) : line;
  },
  "loan.delete": (op, ctx) => t("sync.loanDelete", { loan: ctx.loan(op.loan) }),

  "game.create": ({ data }) => gameLabel(data),
  "game.update": (op, ctx) => changeSummary(ctx.game(op.game), gameChanges(op)),
  "game.delete": (op, ctx) => t("sync.gameDelete", { game: ctx.game(op.game) }),

  // Lot 19 : un tutoriel terminé ou quitté. Une clé que ce client ne connaît pas (file écrite par une version plus récente) se lit telle quelle.
  "tutorial.record": ({ tutorial_key, data }) => {
    if (tutorial_key === ONBOARDING_HIDDEN_KEY) return t("sync.onboardingHidden");
    const title = Object.hasOwn(TUTORIAL_TITLES, tutorial_key) ? TUTORIAL_TITLES[tutorial_key] : tutorial_key;
    return t(data.status === "completed" ? "sync.tutorialCompleted" : "sync.tutorialQuit", { title: quote(title) });
  },
};

export function describeOperation(operation: VtesOperation, ctx: DescribeContext): string {
  const describe = DESCRIBERS[operation.type] as ((operation: VtesOperation, ctx: DescribeContext) => string) | undefined;
  // Une opération venue d'une file plus récente que ce code (type inconnu) :
  // même erreur que l'ancien `default` du `switch`.
  if (!describe) return assertNever(operation as never, "Operation type without a label");
  return describe(operation, ctx);
}
