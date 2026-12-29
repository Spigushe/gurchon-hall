import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Stepper } from "../../src/components/Stepper";

describe("Stepper : intitulé et complément pour les lecteurs d'écran (Lot 14b)", () => {
  it("sans complément, l'intitulé seul nomme le champ et les boutons", () => {
    render(<Stepper value={2} onChange={() => {}} label="Exemplaires possédés" />);
    expect(screen.getByRole("spinbutton", { name: "Exemplaires possédés" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retirer : Exemplaires possédés" })).toBeTruthy();
  });

  it("avec complément, l'affichage garde l'intitulé court et le nom accessible porte la carte", () => {
    const { container } = render(
      <Stepper value={1} onChange={() => {}} label="Exemplaires" labelDetail="Awe (EN)" />,
    );
    expect(screen.getByRole("spinbutton", { name: "Exemplaires : Awe (EN)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ajouter : Exemplaires : Awe (EN)" })).toBeTruthy();
    expect(container.querySelector(".stepper-field__label")?.textContent).toBe("Exemplaires");
  });
});

describe("Stepper en rangée (D36)", () => {
  it("garde le champ saisissable et ne montre pas l'intitulé, qui le nomme toujours", () => {
    const { container } = render(<Stepper value={1} onChange={() => {}} label="Rendus : Awe (EN)" variant="row" />);
    expect(screen.getByRole("spinbutton", { name: "Rendus : Awe (EN)" })).toBeTruthy();
    expect(container.querySelector(".stepper-field__label")?.classList.contains("sr-only")).toBe(true);
  });

  it("la variante de formulaire garde l'intitulé visible", () => {
    const { container } = render(<Stepper value={1} onChange={() => {}} label="Copies" />);
    expect(container.querySelector(".stepper-field__label")?.classList.contains("sr-only")).toBe(false);
  });
});
