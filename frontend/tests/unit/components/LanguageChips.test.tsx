import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { LanguageChips } from "../../../src/components/LanguageChips";

/**
 * Le choix de la langue d'une ligne de stock : EN, FR, ES en puces, le reste
 * derrière « Autre ». Le stock se compte par langue : un choix qui se perd en
 * route change la ligne écrite.
 */

afterEach(cleanup);

const OPTIONS = [
  { code: "EN", label: "Anglais" },
  { code: "FR", label: "Français" },
  { code: "ES", label: "Espagnol" },
  { code: "DE", label: "Allemand" },
  { code: "PT", label: "Portugais" },
];

function Host({ start, options = OPTIONS, disabled = false }: { start: string; options?: typeof OPTIONS; disabled?: boolean }) {
  const [value, setValue] = useState(start);
  return (
    <>
      <LanguageChips legend="Langue" value={value} onChange={setValue} options={options} disabled={disabled} />
      <output data-testid="value">{value}</output>
    </>
  );
}

const value = () => screen.getByTestId("value").textContent;

describe("<LanguageChips />", () => {
  it("une puce principale choisit sa langue ; « Autre » n'ouvre aucun sélecteur tant qu'on n'y est pas", () => {
    render(<Host start="EN" />);
    expect(screen.queryByLabelText("Autre langue")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "FR" }));
    expect(value()).toBe("FR");
  });

  it("« Autre » prend la première langue de la liste, puis le sélecteur en choisit une autre", () => {
    render(<Host start="EN" />);
    fireEvent.click(screen.getByRole("radio", { name: /Autre/ }));
    expect(value()).toBe("DE");
    const select = screen.getByLabelText("Autre langue");
    expect(select).toHaveValue("DE");
    fireEvent.change(select, { target: { value: "PT" } });
    expect(value()).toBe("PT");
  });

  it("garde la langue déjà choisie quand on reclique « Autre »", () => {
    render(<Host start="PT" />);
    expect(screen.getByLabelText("Autre langue")).toHaveValue("PT");
    fireEvent.click(screen.getByRole("radio", { name: /Autre/ }));
    expect(value()).toBe("PT");
  });

  it("sans autre langue, « Autre » est désactivé ; une valeur inconnue reste choisie et lisible", () => {
    const main = OPTIONS.slice(0, 3);
    const { unmount } = render(<Host start="EN" options={main} />);
    expect(screen.getByRole("radio", { name: /Autre/ })).toBeDisabled();
    unmount();

    render(<Host start="JA" options={main} />);
    expect(screen.getByLabelText("Autre langue")).toHaveValue("JA");
    expect(screen.getByRole("option", { name: "JA" })).toBeInTheDocument();
  });

  it("désactive tout le groupe", () => {
    render(<Host start="EN" disabled />);
    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeDisabled();
  });
});
