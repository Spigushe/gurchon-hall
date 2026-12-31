import type { EventTier } from "../../offline/vtes";
import { DECK_ARCHETYPE_LABELS } from "../../offline/vtes";
import type { DeckTableRow } from "../decks/deckTablesModel";
import { seatPositions } from "../analysis/analysisModel";
import {
  finalLabel,
  preliminaryScore,
  rankingLabel,
  roundTitle,
  roundsPlayedLabel,
  scoreLabel,
  tournamentDates,
  versionDate,
  type ReportDeck,
  type ReportRound,
  type ReportSeat,
  type ReportSnapshot,
} from "./reportModel";
import { formatList } from "../../i18n/format";
import { t } from "../../i18n/translate";

/**
 * La page imprimée du compte-rendu (handoff `docs/lots/13b-compte-rendu/handoff/COMPTE-RENDU.md`,
 * trame A « Fiche »), en fonctions pures : ce que chaque bloc écrit. La mise en
 * page vit dans `ReportPrint.tsx` et `reportPrint.css`.
 */

export const PRINT_KICKER = t("report.printKicker");

const TIER: Record<EventTier, string> = {
  standard: t("report.tierStandard"),
  national_championship: t("report.tierNational"),
  grand_prix: t("report.tierGrandPrix"),
  continental_championship: t("report.tierContinental"),
};

/** « ronde 2 », « rondes 1 et 3 », « rondes 1, 2 et 3 », « rondes 2 et 3, finale », « finale ». */
export function roundsList(numbers: readonly number[], final: boolean): string {
  const sorted = [...numbers].sort((a, b) => a - b);
  if (sorted.length === 0) return final ? t("report.listFinal") : "";
  const listed =
    sorted.length === 1 ? t("report.listRound", { n: sorted[0] }) : t("report.listRounds", { list: formatList(sorted.map(String)) });
  return final ? t("report.listWithFinal", { rounds: listed }) : listed;
}

/** Les lignes de deck de l'en-tête : « Guns — Rush », et en multi-deck « · rondes 1 et 3 ». */
export function deckLines(snapshot: ReportSnapshot): string[] {
  const multi = snapshot.tournament.deck_policy === "multi";
  return snapshot.decks.map((deck) => {
    const title = deck.archetype ? `${deck.name} — ${DECK_ARCHETYPE_LABELS[deck.archetype]}` : deck.name;
    if (!multi) return title;
    const played = snapshot.rounds.filter((round) => round.seats.some((seat) => seat.is_me && seat.deck_id === deck.deck_id));
    const numbers = played.flatMap((round) => (round.round_type === "preliminary" && round.round_number !== null ? [round.round_number] : []));
    const where = roundsList(numbers, played.some((round) => round.round_type === "final"));
    return where ? `${title} · ${where}` : title;
  });
}

/** « Construit · mono-deck · 3R+F » ; « +F » quand une finale figure au compte-rendu. */
export function formatFact(snapshot: ReportSnapshot): string {
  const { tournament } = snapshot;
  const format = t(
    tournament.format === "draft" ? "report.formatDraft" : tournament.format === "constructed" ? "report.formatConstructed" : "report.formatOther",
  );
  const policy = t(tournament.deck_policy === "multi" ? "report.multiDeck" : "report.monoDeck");
  const preliminaries = snapshot.rounds.filter((round) => round.round_type === "preliminary").length;
  const count = tournament.round_count ?? preliminaries;
  const final = snapshot.rounds.some((round) => round.round_type === "final");
  const structure = count > 0 ? `${count}R${final ? "+F" : ""}` : final ? "F" : null;
  return [format, policy, structure].filter(Boolean).join(" · ");
}

export interface PrintFact {
  label: string;
  value: string;
}

/** La grille de faits de l'en-tête, dans l'ordre du handoff, ceux qui existent. */
export function headerFactsGrid(snapshot: ReportSnapshot, author: string | null): PrintFact[] {
  const { tournament } = snapshot;
  const multiDay = tournament.end_date !== null && tournament.end_date !== tournament.start_date;
  const venue = tournament.venue ? [tournament.venue.name, tournament.venue.city].filter(Boolean).join(", ") : "";
  const facts: Array<PrintFact | null> = [
    { label: t(multiDay ? "report.factDates" : "report.factDate"), value: tournamentDates(tournament.start_date, tournament.end_date) },
    venue ? { label: t("report.factVenue"), value: venue } : null,
    { label: t("report.factTier"), value: TIER[tournament.event_tier] },
    { label: t("report.factFormat"), value: formatFact(snapshot) },
    tournament.player_count === null ? null : { label: t("report.factAttendance"), value: t("report.attendance", { count: tournament.player_count }) },
    tournament.deck_policy === "multi" && tournament.final_deck_rule
      ? {
          label: t("report.factFinal"),
          value: t(tournament.final_deck_rule === "best_performing" ? "report.finalBestDeck" : "report.finalFreeChoice"),
        }
      : null,
    author ? { label: t("report.factAuthor"), value: `@${author}` } : null,
  ];
  return facts.filter((fact): fact is PrintFact => fact !== null);
}

export interface ResultCell {
  label: string;
  big: string;
  small: string | null;
}

/** Les cases du résultat qui existent, tassées à gauche. */
export function resultCells(snapshot: ReportSnapshot): ResultCell[] {
  const { summary, tournament } = snapshot;
  const ranking = tournament.my_ranking === null ? null : rankingLabel(tournament.my_ranking, tournament.player_count);
  const final = finalLabel(summary);
  const cells: Array<ResultCell | null> = [
    ranking ? { label: t("report.standingsLabel"), big: ranking, small: t("report.finalStanding") } : null,
    summary.rounds_played > 0 ? { label: t("report.preliminaries"), big: preliminaryScore(summary), small: roundsPlayedLabel(summary) } : null,
    final ? { label: t("report.factFinal"), big: final, small: null } : null,
  ];
  return cells.filter((cell): cell is ResultCell => cell !== null);
}

/** Un paragraphe par bloc séparé d'une ligne vide ; les sauts simples restent (pre-line). */
export function noteParagraphs(notes: string | null): string[] {
  if (!notes) return [];
  return notes
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== "");
}

/** La sous-ligne de tête de ronde : deck de la ronde en multi-deck, puis « Table à n ». */
export function roundSub(round: ReportRound, snapshot: ReportSnapshot): string | null {
  const me = round.seats.find((seat) => seat.is_me);
  const deck = snapshot.tournament.deck_policy === "multi" && me?.deck_id != null
    ? snapshot.decks.find((item) => item.deck_id === me.deck_id)?.name
    : null;
  const table = round.seats.length > 1 ? t("report.tableSize", { total: round.player_count }) : null;
  const parts = [deck, table].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

export { roundTitle };

/** Mon score de la ronde, sans « pas de GW ». */
export function roundScore(round: ReportRound): string | null {
  const me = round.seats.find((seat) => seat.is_me);
  return me ? scoreLabel(me.victory_points, me.game_win) : null;
}

export interface PrintSeat {
  seat: ReportSeat;
  /** « 3 », ou « – » pour mon siège non saisi. */
  number: string;
  player: string;
  /** Deck adverse : « Ventrue · Vote · « Princes de Paris » » ; le mien : son nom. */
  deck: string | null;
  position: string | null;
  /** « Note sur Thomas · », « Note sur le siège 4 · », si une note est incluse. */
  noteLabel: string | null;
}

function opponentDeck(seat: ReportSeat): string | null {
  const parts = [
    seat.clan_name,
    seat.deck_archetype ? DECK_ARCHETYPE_LABELS[seat.deck_archetype] : null,
    seat.deck_name ? t("report.quotedDeck", { name: seat.deck_name }) : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

/**
 * Les lignes de la table : les sièges dans l'ordre ; ma ligne sans siège vient
 * en dernier, « – », avec « siège non saisi » et sans position.
 */
export function printSeats(round: ReportRound, myLabel = t("report.me")): PrintSeat[] {
  const me = round.seats.find((seat) => seat.is_me);
  const { prey, predator } = seatPositions(me?.seat ?? null, round.player_count);
  const position = (seat: ReportSeat) => {
    if (seat.is_me || seat.seat === null) return null;
    if (seat.seat === prey && seat.seat === predator) return t("report.seatPreyAndPredator");
    if (seat.seat === prey) return t("report.seatPrey");
    if (seat.seat === predator) return t("report.seatPredator");
    return null;
  };
  const rows = round.seats.map((seat): PrintSeat => {
    const named = seat.player_name ?? null;
    const otherNote = seat.seat !== null ? t("report.noteOnSeat", { seat: seat.seat }) : t("report.note");
    const noteFor = seat.is_me ? t("report.noteMine") : named ? t("report.noteOnPlayer", { name: named }) : otherNote;
    return {
      seat,
      number: seat.seat === null ? "–" : String(seat.seat),
      player: seat.is_me ? myLabel : (named ?? t("report.unnamedPlayer")),
      deck: seat.is_me
        ? [seat.deck_name, seat.seat === null ? t("report.seatNotEntered") : null].filter(Boolean).join(" · ") || null
        : opponentDeck(seat),
      position: position(seat),
      noteLabel: seat.notes ? noteFor : null,
    };
  });
  const mine = rows.filter((row) => row.seat.is_me && row.seat.seat === null);
  return [...rows.filter((row) => !mine.includes(row)), ...mine];
}

/** « groupe 6 », « groupes 5 et 6 », « groupes 4, 5 et 6 ». */
export function groupsText(rows: readonly DeckTableRow[]): string | null {
  const groups = [
    ...new Set(rows.flatMap((row) => (row.facts?.card.groupCode && /^\d+$/.test(row.facts.card.groupCode) ? [Number(row.facts.card.groupCode)] : []))),
  ].sort((a, b) => a - b);
  if (groups.length === 0) return null;
  if (groups.length === 1) return t("report.oneGroup", { n: groups[0] });
  return t("report.groups", { list: formatList(groups.map(String)) });
}

// Zero takes the plural here, unlike the French plural rule.
const cards = (total: number) => t("report.cards", { count: total === 1 ? 1 : 2, total });

/** « Crypte 12 cartes · bibliothèque 80 cartes · Rush ». */
export function listSub(deck: ReportDeck, crypt: number, library: number): string {
  return [t("report.listCrypt", { cards: cards(crypt) }), t("report.listLibrary", { cards: cards(library) }), deck.archetype ? DECK_ARCHETYPE_LABELS[deck.archetype] : null]
    .filter(Boolean)
    .join(" · ");
}

export { cards as cardsLabel };

export type PrintState =
  | { kind: "version"; number: number; createdAt: string }
  | { kind: "older"; number: number; createdAt: string; latestNumber: number; latestCreatedAt: string }
  | { kind: "preview"; date: string };

/** Le pied de chaque page, sans « Page n / N », qui vient du compteur `@page`. */
export function footerText(tournamentName: string, state: PrintState, site: string): string {
  const version =
    state.kind === "preview"
      ? t("report.footerPreview", { date: versionDate(state.date) })
      : t("report.footerVersion", { version: state.number, date: versionDate(state.createdAt) });
  return t("report.footerLine", { name: tournamentName, version, site });
}

/** Le bandeau de chaque page, pour un aperçu ou une version antérieure ; `null` sinon. */
export function bandText(state: PrintState): string | null {
  if (state.kind === "preview") {
    return t("report.bandPreview");
  }
  if (state.kind === "older") {
    return t("report.bandOlder", { version: state.number, latest: state.latestNumber, date: versionDate(state.latestCreatedAt) });
  }
  return null;
}

/** Une chaîne CSS : `\` et `"` échappés, sauts de ligne remplacés par une espace. */
export function cssString(text: string): string {
  return `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]+/g, " ")}"`;
}

/** La règle `@page` du pied et, s'il y a lieu, du bandeau (handoff, « Pied de page »). */
export function pageRule(footer: string, band: string | null): string {
  const left = `@page { @bottom-left { content: ${cssString(footer)}; } }`;
  // `reportPrint.css` writes « Page n / N »; another word for "page" overrides it here.
  const word = t("report.pageWord");
  const bottom =
    word === "Page" ? left : `${left}\n@page { @bottom-right { content: ${cssString(`${word} `)} counter(page) " / " counter(pages); } }`;
  return band === null ? bottom : `${bottom}\n@page { margin-top: 24mm; @top-left { content: ${cssString(band)}; } }`;
}
