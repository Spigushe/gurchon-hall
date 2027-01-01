import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { TourCard } from "../../../../src/features/tour/TourCard";
import type { TourDefinition } from "../../../../src/features/tour/tours";
import { placementFor, TARGET_WAIT_MS, TOUR_ACTIVE_ATTR } from "../../../../src/features/tour/tourTargets";
import { placeElement, stubLayout } from "./layout";

const TOUR: TourDefinition = {
  key: "essai",
  title: "Essai",
  summary: "Un tutoriel de test.",
  article: "premiers-pas",
  steps: [
    { id: "a", title: "Première", text: "Texte A.", target: "cible-a", targetLabel: "le bouton A" },
    { id: "b", title: "Deuxième", text: "Texte B." },
    { id: "c", title: "Troisième", text: "Texte C.", target: "cible-absente", targetLabel: "le bouton C", missing: "Le bouton C manque ici." },
    { id: "d", title: "Fin", text: "Texte D." },
  ],
};

/** La carte pilotée comme le fait le fournisseur : un numéro d'étape et trois rappels. */
function Harness({ onQuit, onFinish, start = 0 }: { onQuit: () => void; onFinish: () => void; start?: number }) {
  const [index, setIndex] = useState(start);
  return (
    <>
      <button type="button" data-tour="cible-a" data-testid="cible-a">
        A
      </button>
      <TourCard
        tour={TOUR}
        index={index}
        onPrevious={() => setIndex((value) => Math.max(0, value - 1))}
        onNext={() => (index >= TOUR.steps.length - 1 ? onFinish() : setIndex((value) => value + 1))}
        onQuit={onQuit}
      />
    </>
  );
}

const noop = () => {};

describe("carte de tutoriel : contenu et commandes", () => {
  it("montre titre, explication, progression « 1 sur 4 », et Précédent inactif sur la première étape", async () => {
    stubLayout();
    render(<Harness onQuit={noop} onFinish={noop} />);
    expect(screen.getByTestId("tour-title")).toHaveTextContent("Première");
    expect(screen.getByTestId("tour-text")).toHaveTextContent("Texte A.");
    expect(screen.getByTestId("tour-progress")).toHaveTextContent("1 sur 4");
    expect(screen.getByTestId("tour-previous")).toBeDisabled();
    expect(screen.getByTestId("tour-next")).toHaveTextContent("Suivant");
    await waitFor(() => expect(screen.getByTestId("tour-target-label")).toHaveTextContent("Repère : le bouton A."));
  });

  it("avance, recule et se termine sur la dernière étape", async () => {
    stubLayout();
    const onFinish = vi.fn();
    render(<Harness onQuit={noop} onFinish={onFinish} />);
    fireEvent.click(screen.getByTestId("tour-next"));
    expect(screen.getByTestId("tour-progress")).toHaveTextContent("2 sur 4");
    fireEvent.click(screen.getByTestId("tour-previous"));
    expect(screen.getByTestId("tour-progress")).toHaveTextContent("1 sur 4");
    fireEvent.click(screen.getByTestId("tour-next"));
    fireEvent.click(screen.getByTestId("tour-next"));
    fireEvent.click(screen.getByTestId("tour-next"));
    expect(screen.getByTestId("tour-progress")).toHaveTextContent("4 sur 4");
    expect(screen.getByTestId("tour-next")).toHaveTextContent("Terminer");
    expect(onFinish).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("tour-next"));
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it("appelle Quitter", () => {
    stubLayout();
    const onQuit = vi.fn();
    render(<Harness onQuit={onQuit} onFinish={noop} />);
    fireEvent.click(screen.getByTestId("tour-quit"));
    expect(onQuit).toHaveBeenCalledTimes(1);
  });

  it("porte un nom et une région annoncée, qui suit l'étape", () => {
    stubLayout();
    render(<Harness onQuit={noop} onFinish={noop} />);
    expect(screen.getByRole("region", { name: "Tutoriel : Essai" })).toBeInTheDocument();
    const live = screen.getByTestId("tour-live");
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live).toHaveTextContent("Étape 1 sur 4 : Première.");
    fireEvent.click(screen.getByTestId("tour-next"));
    expect(live).toHaveTextContent("Étape 2 sur 4 : Deuxième.");
  });

  it("prend le focus à chaque étape, et le rend en partant", () => {
    stubLayout();
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
    const { unmount } = render(<Harness onQuit={noop} onFinish={noop} />);
    expect(screen.getByTestId("tour-card")).toHaveFocus();
    screen.getByTestId("tour-next").focus();
    fireEvent.click(screen.getByTestId("tour-next"));
    expect(screen.getByTestId("tour-card")).toHaveFocus();
    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it("se pose dans un portail marqué comme une feuille, pour rester utilisable sous une feuille du bureau", () => {
    stubLayout();
    render(<Harness onQuit={noop} onFinish={noop} />);
    expect(screen.getByTestId("tour-card").closest("[data-sheet-portal]")).not.toBeNull();
  });
});

describe("carte de tutoriel : clavier", () => {
  it("Échap quitte, et l'événement ne va pas plus loin", () => {
    stubLayout();
    const onQuit = vi.fn();
    const outside = vi.fn();
    document.addEventListener("keydown", outside);
    render(<Harness onQuit={onQuit} onFinish={noop} />);
    fireEvent.keyDown(screen.getByTestId("tour-card"), { key: "Escape" });
    document.removeEventListener("keydown", outside);
    expect(onQuit).toHaveBeenCalledTimes(1);
    expect(outside).not.toHaveBeenCalled();
  });

  it("→ et Entrée (sur la carte) avancent, ← recule", () => {
    stubLayout();
    render(<Harness onQuit={noop} onFinish={noop} />);
    const card = screen.getByTestId("tour-card");
    fireEvent.keyDown(card, { key: "ArrowRight" });
    expect(screen.getByTestId("tour-progress")).toHaveTextContent("2 sur 4");
    fireEvent.keyDown(card, { key: "Enter" });
    expect(screen.getByTestId("tour-progress")).toHaveTextContent("3 sur 4");
    fireEvent.keyDown(card, { key: "ArrowLeft" });
    expect(screen.getByTestId("tour-progress")).toHaveTextContent("2 sur 4");
    fireEvent.keyDown(card, { key: "ArrowLeft" });
    fireEvent.keyDown(card, { key: "ArrowLeft" });
    expect(screen.getByTestId("tour-progress")).toHaveTextContent("1 sur 4");
  });

  it("Entrée sur un bouton garde son sens : elle ne fait pas avancer la carte", () => {
    stubLayout();
    render(<Harness onQuit={noop} onFinish={noop} />);
    fireEvent.keyDown(screen.getByTestId("tour-previous"), { key: "Enter" });
    expect(screen.getByTestId("tour-progress")).toHaveTextContent("1 sur 4");
  });
});

describe("carte de tutoriel : la cible", () => {
  it("met en évidence la cible par un attribut, et le retire en partant", async () => {
    stubLayout();
    const { unmount } = render(<Harness onQuit={noop} onFinish={noop} />);
    const target = screen.getByTestId("cible-a");
    await waitFor(() => expect(target).toHaveAttribute(TOUR_ACTIVE_ATTR, "true"));
    fireEvent.click(screen.getByTestId("tour-next"));
    await waitFor(() => expect(target).not.toHaveAttribute(TOUR_ACTIVE_ATTR));
    unmount();
  });

  it("prend le premier élément visible quand le même ancrage est posé deux fois", async () => {
    stubLayout((element) => element.getAttribute("data-testid") === "cible-a-bureau");
    render(
      <>
        <button type="button" data-tour="cible-a" data-testid="cible-a-bureau">
          bureau
        </button>
        <Harness onQuit={noop} onFinish={noop} />
      </>,
    );
    await waitFor(() => expect(screen.getByTestId("cible-a")).toHaveAttribute(TOUR_ACTIVE_ATTR, "true"));
    expect(screen.getByTestId("cible-a-bureau")).not.toHaveAttribute(TOUR_ACTIVE_ATTR);
  });

  it("cible absente : le dit au bout du délai, remplace Suivant par Passer, et ne bloque rien", async () => {
    stubLayout();
    const onFinish = vi.fn();
    render(<Harness onQuit={noop} onFinish={onFinish} start={2} />);
    // Tant que la cible peut encore apparaître, rien n'est annoncé.
    expect(screen.queryByTestId("tour-missing")).not.toBeInTheDocument();
    expect(screen.getByTestId("tour-card")).toHaveAttribute("data-target-state", "searching");
    await waitFor(() => expect(screen.getByTestId("tour-missing")).toHaveTextContent("Le bouton C manque ici."), {
      timeout: TARGET_WAIT_MS + 2000,
    });
    expect(screen.getByTestId("tour-card")).toHaveAttribute("data-target-state", "missing");
    expect(screen.getByTestId("tour-next")).toHaveTextContent("Passer");
    expect(screen.queryByTestId("tour-target-label")).not.toBeInTheDocument();
    expect(screen.getByTestId("tour-live")).toHaveTextContent("Le bouton C manque ici.");
    // « Passer » avance : la carte ne retient personne.
    fireEvent.click(screen.getByTestId("tour-next"));
    expect(screen.getByTestId("tour-progress")).toHaveTextContent("4 sur 4");
    expect(onFinish).not.toHaveBeenCalled();
    // Précédent et Quitter restent disponibles.
    expect(screen.getByTestId("tour-previous")).toBeEnabled();
    expect(screen.getByTestId("tour-quit")).toBeEnabled();
  });

  it("cible masquée par CSS : traitée comme absente", async () => {
    stubLayout((element) => element.getAttribute("data-testid") === "cible-a");
    render(<Harness onQuit={noop} onFinish={noop} />);
    await waitFor(() => expect(screen.getByTestId("tour-missing")).toBeInTheDocument(), { timeout: TARGET_WAIT_MS + 2000 });
    expect(screen.getByTestId("tour-missing")).toHaveTextContent("n'est pas affiché pour le moment");
    expect(screen.getByTestId("cible-a")).not.toHaveAttribute(TOUR_ACTIVE_ATTR);
  });

  it("une cible qui apparaît après coup est trouvée (feuille qui s'ouvre, page qui se charge)", async () => {
    stubLayout();
    render(<Harness onQuit={noop} onFinish={noop} start={2} />);
    await act(async () => {
      const late = document.createElement("div");
      late.setAttribute("data-tour", "cible-absente");
      document.body.appendChild(late);
    });
    await waitFor(() => expect(screen.getByTestId("tour-card")).toHaveAttribute("data-target-state", "found"));
    expect(screen.queryByTestId("tour-missing")).not.toBeInTheDocument();
    expect(screen.getByTestId("tour-next")).toHaveTextContent("Suivant");
    document.querySelector('[data-tour="cible-absente"]')?.remove();
  });

  it("se range loin de la cible : en haut pour une cible dans la moitié basse, à gauche pour une cible à droite", async () => {
    stubLayout();
    render(<Harness onQuit={noop} onFinish={noop} />);
    const target = screen.getByTestId("cible-a");
    placeElement(target, { top: window.innerHeight - 60, left: window.innerWidth - 100 });
    fireEvent(window, new Event("resize"));
    await waitFor(() => expect(screen.getByTestId("tour-card")).toHaveAttribute("data-vertical", "top"));
    expect(screen.getByTestId("tour-card")).toHaveAttribute("data-horizontal", "left");
    placeElement(target, { top: 10, left: 10 });
    fireEvent(window, new Event("resize"));
    await waitFor(() => expect(screen.getByTestId("tour-card")).toHaveAttribute("data-vertical", "bottom"));
    expect(screen.getByTestId("tour-card")).toHaveAttribute("data-horizontal", "right");
  });

  it("stays at the bottom, above the tab bar, for a tab at the bottom of the screen", () => {
    const bar = document.createElement("nav");
    const tab = bar.appendChild(document.createElement("a"));
    placeElement(tab, { top: window.innerHeight - 60, left: 10 });
    expect(placementFor(tab).vertical).toBe("top");
    bar.setAttribute("data-tour-bar", "");
    expect(placementFor(tab).vertical).toBe("bottom");
  });

  it("une étape sans cible n'annonce rien d'absent", () => {
    stubLayout();
    render(<Harness onQuit={noop} onFinish={noop} start={1} />);
    expect(screen.getByTestId("tour-card")).toHaveAttribute("data-target-state", "none");
    expect(screen.queryByTestId("tour-missing")).not.toBeInTheDocument();
  });
});
