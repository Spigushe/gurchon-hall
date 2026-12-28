import { assertNever } from "../../offline/core";
import { ONBOARDING_HIDDEN_KEY, TUTORIAL_TITLES, type VtesOperation } from "../../offline/vtes";
import { formatDayMonth, plural } from "../../labels";

/**
 * Libellé en français d'une opération de la file. Fonction pure : tout ce qu'il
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

export const quote = (name: string) => `« ${name} »`;

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** « Partie du 24/10, ronde 2 », « …, finale », « Partie du 24/10 » (amicale). */
export function gameLabel(game: {
  played_at: string;
  round_type?: "casual" | "preliminary" | "final";
  round_number?: number | null;
}): string {
  const day = `Partie du ${formatDayMonth(game.played_at)}`;
  if (game.round_type === "final") return `${day}, finale`;
  if (game.round_type === "preliminary") {
    return game.round_number != null ? `${day}, ronde ${game.round_number}` : `${day}, ronde`;
  }
  return day;
}

type OperationOf<T extends VtesOperation["type"]> = Extract<VtesOperation, { type: T }>;
type Describers = { [T in VtesOperation["type"]]: (operation: OperationOf<T>, ctx: DescribeContext) => string };

/** « Deck « Banu » : archivage, renommage en « X » », ou « … : modification » sans détail. */
const changeSummary = (subject: string, changes: string[]) =>
  `${sentence(subject)} : ${changes.join(", ") || "modification"}`;

/** « 2 proxies », « 1 exemplaire », « 1 exemplaire et 2 proxies » : les parts d'un changement d'impression. */
function reprintParts(data: OperationOf<"deck_card.reprint">["data"]): string {
  const parts: string[] = [];
  if ((data.real_quantity ?? 0) > 0) parts.push(plural(data.real_quantity ?? 0, "exemplaire"));
  if ((data.proxy_quantity ?? 0) > 0) parts.push(plural(data.proxy_quantity ?? 0, "proxy", "proxies"));
  return parts.join(" et ");
}

const proxyNote = (proxyQuantity: number) => (proxyQuantity > 0 ? `, dont ${proxyQuantity} en proxy` : "");

function deckChanges(data: OperationOf<"deck.update">["data"]): string[] {
  const changes: string[] = [];
  if (data.archived === true) changes.push("archivage");
  if (data.archived === false) changes.push("désarchivage");
  if (data.status !== undefined) changes.push("statut demandé, ignoré depuis la v2.3");
  if (data.name !== undefined) changes.push(`renommage en ${quote(data.name)}`);
  if (data.proxy_allowed === true) changes.push("autorisation des proxies");
  if (data.proxy_allowed === false) changes.push("interdiction des proxies");
  if (data.archetype !== undefined || data.notes !== undefined) changes.push("informations");
  return changes;
}

function venueChanges(data: OperationOf<"venue.update">["data"]): string[] {
  const changes: string[] = [];
  if (data.name !== undefined) changes.push(`renommage en ${quote(data.name)}`);
  if (data.city !== undefined) changes.push("ville");
  if (data.notes !== undefined) changes.push("notes");
  return changes;
}

function tournamentChanges(data: OperationOf<"tournament.update">["data"]): string[] {
  const changes: string[] = [];
  if (data.name !== undefined) changes.push(`renommage en ${quote(data.name)}`);
  if (data.deck_policy === "mono") changes.push("passage en mono-deck");
  if (data.deck_policy === "multi") changes.push("passage en multi-deck");
  if (data.final_deck_rule !== undefined && data.deck_policy === undefined) {
    changes.push("règle du deck de finale");
  }
  if (data.event_tier !== undefined) changes.push("niveau");
  if (data.round_count !== undefined) changes.push("nombre de rondes");
  if (data.player_count !== undefined) changes.push("nombre de joueurs");
  if (data.my_ranking !== undefined) changes.push("classement final");
  if (data.start_date !== undefined || data.end_date !== undefined) changes.push("dates");
  if (data.venue !== undefined) changes.push("lieu");
  if (data.format !== undefined || data.notes !== undefined) changes.push("informations");
  return changes;
}

function inventoryChanges(data: OperationOf<"inventory.update">["data"]): string[] {
  const changes: string[] = [];
  if (data.name !== undefined) changes.push(`renommage en ${quote(data.name)}`);
  if (data.kind !== undefined) changes.push("genre");
  if (data.icon !== undefined || data.color !== undefined) changes.push("symbole");
  if (data.notes !== undefined) changes.push("notes");
  return changes;
}

/** « , dans le rangement « Classeur » » : rien quand l'opération vise « Non rangé » par défaut (omission). */
const inRange = (ref: InventoryRef | null | undefined, ctx: DescribeContext) =>
  ref ? `, dans le ${ctx.inventory(ref)}` : "";

/** « 17/12 » : jour et mois d'un jour de calendrier `AAAA-MM-JJ`, sans passer par le fuseau. */
const dayMonth = (day: string) => {
  const [, month, date] = day.split("-");
  return month && date ? `${date}/${month}` : day;
};

/** « 3 exemplaires » : la somme des quantités des lignes d'un prêt ou d'un retour. */
const copies = (lines: ReadonlyArray<{ quantity: number }>) =>
  plural(
    lines.reduce((total, line) => total + line.quantity, 0),
    "exemplaire",
  );

/** « prêt du 17/12, joueur « Marc » » : un prêt ou un emprunt connu du miroir, avec la personne si on la retrouve. */
export function loanLabel(loan: { direction: string; lentOn: string }, person?: string): string {
  const kind = loan.direction === "in" ? "emprunt" : "prêt";
  return `${kind} du ${dayMonth(loan.lentOn)}${person ? `, joueur ${quote(person)}` : ""}`;
}

/** Un prêt encore en file (sa création attend, ou a été refusée) : la personne est déjà dite par le contexte. */
export function queuedLoanLabel(data: { direction: string; lent_on: string }, person: string): string {
  const kind = data.direction === "in" ? "emprunt" : "prêt";
  return `${kind} du ${dayMonth(data.lent_on)}, ${person}`;
}

/** Ni le miroir ni la file ne connaissent le prêt : son numéro, ou une phrase sans numéro. */
export function unknownLoanLabel(ref: LoanRef): string {
  return ref.loan_id != null ? `prêt n° ${ref.loan_id}` : "prêt introuvable localement (supprimé ?)";
}

/**
 * Les decks que les lignes d'un prêt nomment, sans doublon, dans l'ordre : « deck « Banu » »,
 * « deck « Banu » et le deck « Nosferatu » ». Un emprunt y sert un deck (D19), un prêt en est tiré
 * (D12). Vide quand aucune ligne n'en nomme.
 */
function namedDecks(lines: ReadonlyArray<{ deck?: DeckRef | null }>, ctx: DescribeContext): string {
  const names = new Set<string>();
  for (const line of lines) if (line.deck) names.add(ctx.deck(line.deck));
  return [...names].join(" et le ");
}

function loanChanges(data: OperationOf<"loan.update">["data"], ctx: DescribeContext): string[] {
  const changes: string[] = [];
  if (data.player !== undefined) changes.push("personne");
  if (data.lent_on !== undefined) changes.push("date du prêt");
  if (data.due_on !== undefined) changes.push("date de retour prévue");
  if (data.lines !== undefined) {
    const decks = namedDecks(data.lines, ctx);
    changes.push(decks ? `cartes et retours (${decks})` : "cartes et retours");
  }
  if (data.notes !== undefined) changes.push("notes");
  return changes;
}

function gameChanges(operation: OperationOf<"game.update">): string[] {
  const changes: string[] = [];
  if (operation.table) changes.push("table");
  const data = operation.data;
  if (data) {
    if (data.round_number !== undefined || data.round_type !== undefined) changes.push("ronde");
    if (data.tournament !== undefined) changes.push("tournoi");
    if (data.venue !== undefined) changes.push("lieu");
    if (data.played_at !== undefined) changes.push("date");
    if (data.player_count !== undefined) changes.push("nombre de joueurs");
    if (data.notes !== undefined) changes.push("notes");
  }
  return changes;
}

/**
 * Un libellé par type d'opération. Le type `Describers` exige une entrée pour
 * chaque type : un type ajouté à `VtesOperation` sans libellé ne compile pas,
 * comme le faisait l'ancien `switch` avec `assertNever`.
 */
const DESCRIBERS: Describers = {
  "stock.upsert": (op, ctx) => {
    const { card_id, language_code, card_set_id, quantity_owned = 0 } = op.data;
    return `Collection : ${ctx.card(card_id)} (${language_code}, ${ctx.set(card_set_id)}), ${plural(quantity_owned, "exemplaire")}${inRange(op.data.inventory, ctx)}`;
  },
  "stock.delete": (op, ctx) =>
    `Collection : retrait de ${ctx.card(op.card_id)} (${op.language_code}, ${ctx.set(op.card_set_id)})${inRange(op.inventory, ctx)}`,
  "stock.transfer": ({ data }, ctx) =>
    `Collection : transfert de ${data.quantity} × ${ctx.card(data.card_id)} (${data.language_code}, ${ctx.set(data.card_set_id)}), du ${ctx.inventory(data.source)} vers le ${ctx.inventory(data.destination)}`,
  "deck.create": ({ data }) =>
    `Création du deck ${quote(data.name)}${data.proxy_allowed ? " (proxies autorisés)" : ""}`,
  "deck.update": (op, ctx) => changeSummary(ctx.deck(op.deck), deckChanges(op.data)),
  "deck.delete": (op, ctx) => `Suppression du ${ctx.deck(op.deck)}`,
  "deck_card.upsert": (op, ctx) => {
    const { card_id, language_code, card_set_id, quantity, proxy_quantity = 0 } = op.data;
    return `${sentence(ctx.deck(op.deck))} : ${quantity} × ${ctx.card(card_id)} (${language_code}, ${ctx.set(card_set_id)})${proxyNote(proxy_quantity)}`;
  },
  "deck_card.delete": (op, ctx) =>
    `${sentence(ctx.deck(op.deck))} : retrait de ${ctx.card(op.card_id)} (${op.language_code}, ${ctx.set(op.card_set_id)})`,
  "deck_card.reprint": (op, ctx) =>
    `${sentence(ctx.deck(op.deck))} : ${ctx.card(op.card_id)}, changement d'impression de ${reprintParts(op.data)} (${op.language_code}, ${ctx.set(op.card_set_id)}) vers (${op.data.language_code}, ${ctx.set(op.data.card_set_id)})`,
  "bundle.deposit": (op, ctx) =>
    `Versement du produit n° ${op.bundle_id} (${op.data.language_code}, ${plural(op.data.count ?? 1, "exemplaire")})${inRange(op.data.inventory, ctx)}`,

  "inventory.create": ({ data }) => `Création du rangement ${quote(data.name)}`,
  "inventory.update": (op, ctx) => changeSummary(ctx.inventory(op.inventory), inventoryChanges(op.data)),
  "inventory.delete": (op, ctx) =>
    `Suppression du ${ctx.inventory(op.inventory)} (son contenu va dans ${quote("Non rangé")})`,

  "player.create": ({ data }) => `Création du joueur ${quote(data.name)}`,
  "player.update": (op, ctx) =>
    changeSummary(ctx.player(op.player), op.data.name !== undefined ? [`renommage en ${quote(op.data.name)}`] : []),
  "player.delete": (op, ctx) => `Suppression du ${ctx.player(op.player)}`,

  "venue.create": ({ data }) => `Création du lieu ${quote(data.name)}`,
  "venue.update": (op, ctx) => changeSummary(ctx.venue(op.venue), venueChanges(op.data)),
  "venue.delete": (op, ctx) => `Suppression du ${ctx.venue(op.venue)}`,

  "tournament.create": ({ data }) => `Création du tournoi ${quote(data.name)}`,
  "tournament.update": (op, ctx) => changeSummary(ctx.tournament(op.tournament), tournamentChanges(op.data)),
  "tournament.delete": (op, ctx) => `Suppression du ${ctx.tournament(op.tournament)}`,

  "loan.create": ({ data }, ctx) => {
    const decks = namedDecks(data.lines, ctx);
    // Un emprunt sert le deck (D19), un prêt en est tiré (D12).
    const where = decks ? `, ${data.direction === "in" ? "pour" : "depuis"} le ${decks}` : "";
    return `${data.direction === "in" ? "Emprunt" : "Prêt"} du ${dayMonth(data.lent_on)} : ${copies(data.lines)}, ${ctx.player(data.player)}${where}`;
  },
  "loan.update": (op, ctx) => changeSummary(ctx.loan(op.loan), loanChanges(op.data, ctx)),
  "loan.return": (op, ctx) => {
    const decks = namedDecks(op.data.lines, ctx);
    return `${sentence(ctx.loan(op.loan))} : retour de ${copies(op.data.lines)} le ${dayMonth(op.data.returned_on)}${decks ? `, depuis le ${decks}` : ""}`;
  },
  "loan.delete": (op, ctx) => `Suppression du ${ctx.loan(op.loan)}`,

  "game.create": ({ data }) => gameLabel(data),
  "game.update": (op, ctx) => changeSummary(ctx.game(op.game), gameChanges(op)),
  "game.delete": (op, ctx) => `Suppression de la ${ctx.game(op.game)}`,

  // Lot 19 : un tutoriel terminé ou quitté. Une clé que ce client ne connaît pas (file écrite par une version plus récente) se lit telle quelle.
  "tutorial.record": ({ tutorial_key, data }) =>
    tutorial_key === ONBOARDING_HIDDEN_KEY
      ? "Mise en route de l'accueil masquée"
      : `Tutoriel ${quote(Object.hasOwn(TUTORIAL_TITLES, tutorial_key) ? TUTORIAL_TITLES[tutorial_key] : tutorial_key)} : ${data.status === "completed" ? "terminé" : "quitté"}`,
};

export function describeOperation(operation: VtesOperation, ctx: DescribeContext): string {
  const describe = DESCRIBERS[operation.type] as ((operation: VtesOperation, ctx: DescribeContext) => string) | undefined;
  // Une opération venue d'une file plus récente que ce code (type inconnu) :
  // même erreur que l'ancien `default` du `switch`.
  if (!describe) return assertNever(operation as never, "Type d'opération sans libellé");
  return describe(operation, ctx);
}
