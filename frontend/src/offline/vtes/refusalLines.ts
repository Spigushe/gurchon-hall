import { t } from "../../i18n";

/**
 * La mise en forme d'un refus sans champ nouveau au contrat (v2.5.1, C49 et C50) :
 * les motifs d'un refus se séparent par un saut de ligne, et les quantités de D12
 * (« N cartes prêtées ») et de D20 (« N cartes proxy ») s'affichent en gras.
 * L'expression est ancrée sur « pendant le tournoi » : un nombre ailleurs (le
 * discriminant d'un deck, « VEKN 4.5 », le nom d'un tournoi) n'est pas pris. Chaque
 * langue a la sienne (`offline.refusalQuantity`), à côté des deux phrases qu'elle
 * lit ; la française est vérifiée sur la section « messages » des tables de cas
 * communes (`backend/tests/fixtures/lent_deck_cases.json`, `proxy_deck_cases.json`).
 */

/** Un morceau d'un motif : `strong` pour la partie à mettre en gras. */
export interface RefusalSegment {
  text: string;
  strong: boolean;
}

/** Un motif : ses morceaux dans l'ordre, dont la concaténation rend le texte. */
export type RefusalLine = RefusalSegment[];

const QUANTITY = new RegExp(t("offline.refusalQuantity"), "g");

function segmentsOf(line: string): RefusalLine {
  const segments: RefusalLine = [];
  let done = 0;
  for (const match of line.matchAll(QUANTITY)) {
    if (match.index > done) segments.push({ text: line.slice(done, match.index), strong: false });
    segments.push({ text: match[0], strong: true });
    done = match.index + match[0].length;
  }
  if (done < line.length) segments.push({ text: line.slice(done), strong: false });
  return segments;
}

/**
 * Découpe un message de refus (du client ou du serveur) en motifs, un par ligne,
 * et chaque motif en morceaux. Les lignes vides sont ignorées : un message vide
 * rend `[]`. Un message sans saut de ligne, comme un refus enregistré par une
 * v2.5.0, rend un seul motif.
 */
export function refusalLines(message: string): RefusalLine[] {
  return message
    .split("\n")
    .filter((line) => line !== "")
    .map(segmentsOf);
}
