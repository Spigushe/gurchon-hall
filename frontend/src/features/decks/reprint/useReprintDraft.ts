import { useState } from "react";
import type { Printing, ReprintChoices, ReprintOwned, ReprintPart } from "../../../offline/vtes";
import {
  adjustPick,
  clampCount,
  countBound,
  heldParts,
  partHeld,
  pickedTotal,
  samePrinting,
  transferNeed,
  trimPicks,
  type Picks,
} from "./reprintModel";
import { boundedNotice } from "./reprintLabels";

interface Draft {
  part: ReprintPart | null;
  target: Printing | null;
  count: number;
  picks: Picks;
  notice: string | null;
}

const EMPTY: Draft = { part: null, target: null, count: 1, picks: {}, notice: null };

export interface ReprintView {
  part: ReprintPart | null;
  /** Plusieurs parts : l'écran demande laquelle. */
  askPart: boolean;
  target: Printing | null;
  /** L'impression choisie, quand elle est en collection. */
  owned: ReprintOwned | undefined;
  count: number;
  bound: number;
  need: number;
  picks: Picks;
  picked: number;
  notice: string | null;
}

/** La cible du brouillon, si elle est encore proposée (le miroir se relit en direct). */
function validTarget(draft: Draft, part: ReprintPart | null, choices: ReprintChoices): Printing | null {
  if (!draft.target || !part) return null;
  const inOwned = choices.owned.some((item) => samePrinting(item, draft.target as Printing));
  const inOthers = part === "proxy" && choices.others.some((item) => samePrinting(item, draft.target as Printing));
  return inOwned || inOthers ? draft.target : null;
}

/** L'état du contrôle : la part, l'impression, le nombre et les rangements choisis, avec ce qui en découle. */
export function useReprintDraft(line: { quantity: number; proxyQuantity: number }, choices: ReprintChoices) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const parts = heldParts(line);
  const part = draft.part && parts.includes(draft.part) ? draft.part : parts.length === 1 ? parts[0] : null;
  const target = validTarget(draft, part, choices);
  const owned = target ? choices.owned.find((item) => samePrinting(item, target)) : undefined;
  const bound = part ? countBound(partHeld(line, part), part, owned) : 1;
  const count = clampCount(draft.count, bound);
  const need = part ? transferNeed(count, part, owned) : 0;

  const view: ReprintView = {
    part,
    askPart: parts.length > 1,
    target,
    owned,
    count,
    bound,
    need,
    picks: draft.picks,
    picked: pickedTotal(draft.picks),
    notice: draft.notice,
  };

  const choosePart = (next: ReprintPart) => setDraft({ ...EMPTY, part: next });

  const chooseTarget = (next: Printing, label: string) => {
    if (!part) return;
    const nextOwned = choices.owned.find((item) => samePrinting(item, next));
    const nextBound = countBound(partHeld(line, part), part, nextOwned);
    const nextCount = clampCount(count, nextBound);
    const notice = nextCount < count ? boundedNotice(nextCount, label) : null;
    setDraft({ part, target: next, count: nextCount, picks: {}, notice });
  };

  const setCount = (value: number) =>
    setDraft((current) => {
      const nextCount = clampCount(value, bound);
      const nextNeed = part ? transferNeed(nextCount, part, owned) : 0;
      return { ...current, part, target, count: nextCount, picks: trimPicks(current.picks, nextNeed), notice: null };
    });

  const adjust = (key: string, delta: 1 | -1, available: number) =>
    setDraft((current) => ({ ...current, part, target, count, picks: adjustPick(current.picks, key, delta, available, need) }));

  return { view, choosePart, chooseTarget, setCount, adjust };
}
