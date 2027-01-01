import {
  cardPrint,
  createBurstMemory,
  createShutterGate,
  guideRect,
  looksLikeCard,
  measure,
  sideCoverages,
} from "gurchon-card-scan";
import type { AimWaiting, CardPrint } from "gurchon-card-scan";

/** A camera image, shrunk to grey levels, and the sharpness of the text read without shrinking. */
export interface AimFrame {
  gray: Uint8Array;
  width: number;
  height: number;
  sharpness: number;
}

/** `next`: the card in front of the lens is already taken. */
export type AimHint = AimWaiting | "next";

export interface AimVerdict {
  hint: AimHint;
  found: boolean;
  fire: boolean;
}

/**
 * The aim of a burst: says when a card not taken yet stays still and sharp in the frame.
 * `taken` remembers the card photographed, by hand or not, so as not to take it again.
 */
export function createAim() {
  const memory = createBurstMemory();
  let gate = createShutterGate();
  let previous: Uint8Array | null = null;
  let print: CardPrint | null = null;
  return {
    push({ gray, width, height, sharpness }: AimFrame): AimVerdict {
      const rect = guideRect(width, height);
      const found = looksLikeCard(sideCoverages(gray, width, height, rect));
      const before = previous?.length === gray.length ? previous : null;
      const { motion } = measure(gray, before, width, rect);
      previous = gray;
      print = cardPrint(gray, width, rect);
      if (!memory.isNew(found, print)) return { hint: "next", found, fire: false };
      const { fire, waiting } = gate.push({ found, motion, sharpness });
      return { hint: waiting, found, fire };
    },
    taken(): void {
      if (print) memory.taken(print);
      gate = createShutterGate();
    },
  };
}
