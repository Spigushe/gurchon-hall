import { act, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { hrefFor } from "../../../src/app/routes";
import { clampNotes, notesPrintable } from "../../../src/features/decks/checklist/checklistNotes";
import { renderApp } from "./harness";

// Lot 17, P6 : les notes du deck sous le titre de la checklist, bornées à cinq lignes.

async function openChecklist(notes: string | null) {
  const app = await renderApp({ online: false, catalog: true, hash: "#/decks" });
  const { key } = await app.runtime.actions.importDeck({
    deck: { name: "Brujah", status: "active", proxyAllowed: true, ...(notes === null ? {} : { notes }) },
    lines: [{ cardId: 2, languageCode: "EN", cardSetId: 9, quantity: 2, proxyQuantity: 0 }],
  });
  act(() => {
    window.location.hash = hrefFor({ name: "deckChecklist", key });
  });
  return screen.findByTestId("deck-checklist");
}

describe("notes de la checklist", () => {
  it("affiche les notes du deck", async () => {
    await openChecklist("Rush au tour 2\nGarder les Blood Doll");
    const notes = await screen.findByTestId("checklist-notes");
    expect(notes).toHaveTextContent("Rush au tour 2");
    expect(notes.textContent).toContain("\n");
    // Deck normal : les notes s'impriment aussi.
    expect(notes).toHaveAttribute("data-print", "shown");
    expect(screen.queryByTestId("checklist-notes-truncated")).not.toBeInTheDocument();
  });

  it("n'affiche aucun bloc sans notes", async () => {
    await openChecklist(null);
    expect(screen.queryByTestId("checklist-notes")).not.toBeInTheDocument();
  });

  it("tronque de longues notes avec une ellipse et un indice", async () => {
    await openChecklist(["a", "b", "c", "d", "e", "f", "g"].join("\n"));
    const notes = await screen.findByTestId("checklist-notes");
    expect(notes.textContent).toContain("e…");
    expect(notes.textContent).not.toContain("f");
    expect(screen.getByTestId("checklist-notes-truncated")).toBeInTheDocument();
  });
});

describe("clampNotes", () => {
  it("ignore le vide, borne les lignes et les caractères", () => {
    expect(clampNotes(null)).toBeNull();
    expect(clampNotes("  \n ")).toBeNull();
    expect(clampNotes("court")).toEqual({ text: "court", truncated: false });
    const long = clampNotes("x".repeat(900));
    expect(long?.truncated).toBe(true);
    expect(long?.text).toHaveLength(401);
    expect(long?.text.endsWith("…")).toBe(true);
  });
});

describe("notesPrintable", () => {
  it("les notes ne s'impriment plus au-delà de 90 lignes : la feuille prime", () => {
    expect(notesPrintable(60)).toBe(true);
    expect(notesPrintable(90)).toBe(true);
    expect(notesPrintable(91)).toBe(false);
  });
});
