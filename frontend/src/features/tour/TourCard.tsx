import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { PORTAL_MARKER_ATTR } from "../../components/sheetPortal";
import { DEFAULT_MISSING_TEXT, type TourDefinition } from "./tours";
import {
  announcementFor,
  findTourTarget,
  placementFor,
  TARGET_WAIT_MS,
  TOUR_ACTIVE_ATTR,
  type TourPlacement,
} from "./tourTargets";
import { t } from "../../i18n";

type TargetState = "none" | "searching" | "found" | "missing";

interface Found {
  id: string;
  element: HTMLElement | null;
  placement: TourPlacement | null;
}

/**
 * Suit la cible d'une étape : la cherche à l'arrivée, puis à chaque changement du
 * document, à chaque redimensionnement et à chaque défilement (page qui se
 * charge, feuille qui s'ouvre, élément que CSS masque à cette largeur). Trouvée,
 * elle est « found » ; pas encore trouvée, « searching » ; toujours absente passé
 * `TARGET_WAIT_MS`, « missing ». Aucune mise à jour d'état synchrone dans l'effet :
 * tout passe par un observateur ou une minuterie.
 */
function useTourTarget(name: string | undefined, id: string): { state: TargetState; element: HTMLElement | null; placement: TourPlacement | null } {
  const [found, setFound] = useState<Found>({ id: "", element: null, placement: null });
  const [waitedId, setWaitedId] = useState("");

  useEffect(() => {
    if (!name) return;
    const resolve = () => {
      const element = findTourTarget(name);
      const placement = element ? placementFor(element) : null;
      setFound((previous) =>
        previous.id === id &&
        previous.element === element &&
        previous.placement?.vertical === placement?.vertical &&
        previous.placement?.horizontal === placement?.horizontal
          ? previous
          : { id, element, placement },
      );
    };
    const first = setTimeout(resolve, 0);
    const wait = setTimeout(() => setWaitedId(id), TARGET_WAIT_MS);
    const observer = new MutationObserver(resolve);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style", "hidden", "data-tour"] });
    window.addEventListener("resize", resolve);
    window.addEventListener("scroll", resolve, { capture: true, passive: true });
    return () => {
      clearTimeout(first);
      clearTimeout(wait);
      observer.disconnect();
      window.removeEventListener("resize", resolve);
      window.removeEventListener("scroll", resolve, { capture: true });
    };
  }, [name, id]);

  const element = name && found.id === id ? found.element : null;
  const state: TargetState = !name ? "none" : element ? "found" : waitedId === id ? "missing" : "searching";
  return { state, element, placement: element ? found.placement : null };
}

/** Met la cible en évidence (anneau, par attribut) et l'amène à l'écran ; retire l'attribut en partant. */
function useHighlight(element: HTMLElement | null) {
  useEffect(() => {
    if (!element) return;
    element.setAttribute(TOUR_ACTIVE_ATTR, "true");
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    element.scrollIntoView?.({ block: "center", inline: "nearest", behavior: reduce ? "auto" : "smooth" });
    return () => element.removeAttribute(TOUR_ACTIVE_ATTR);
  }, [element]);
}

/**
 * La carte du tutoriel en cours (Lot 19, I5) : titre et explication de l'étape,
 * indicateur « 2 sur 5 », Précédent, Suivant et Quitter. Elle n'a pas de fond qui
 * bloque l'écran : la cible reçoit un anneau, la page reste utilisable.
 *
 * - Portail sous `<body>`, marqué comme une feuille : sous une feuille du bureau,
 *   le reste de l'application est `inert`, pas la carte ;
 * - le focus va à la carte à chaque étape (et revient où il était à la fermeture) ;
 *   une région `aria-live` annonce « Étape 2 sur 5 : … » ;
 * - clavier, focus dans la carte : `Échap` quitte, `→` et `Entrée` (sur la carte)
 *   avancent, `←` recule ; les boutons gardent leur comportement natif ;
 * - cible absente ou masquée : le message le dit, et « Suivant » devient « Passer ».
 *   Rien ne bloque jamais.
 */
export function TourCard({
  tour,
  index,
  onPrevious,
  onNext,
  onQuit,
}: {
  tour: TourDefinition;
  index: number;
  onPrevious: () => void;
  onNext: () => void;
  onQuit: () => void;
}) {
  const step = tour.steps[index];
  const total = tour.steps.length;
  const isFirst = index === 0;
  const isLast = index === total - 1;
  const cardRef = useRef<HTMLDivElement>(null);
  const [portalNode] = useState(() => {
    const node = document.createElement("div");
    node.setAttribute(PORTAL_MARKER_ATTR, "");
    return node;
  });
  const target = useTourTarget(step.target, `${tour.key}:${step.id}`);
  useHighlight(target.element);

  useEffect(() => {
    document.body.appendChild(portalNode);
    const previous = document.activeElement;
    return () => {
      document.body.removeChild(portalNode);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [portalNode]);

  // Le focus suit l'étape : un lecteur d'écran lit la carte, le clavier agit dessus.
  useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
  }, [index, tour.key]);

  const missingText = target.state === "missing" ? (step.missing ?? DEFAULT_MISSING_TEXT) : null;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const consume = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (event.key === "Escape") {
      consume();
      onQuit();
    } else if (event.key === "ArrowRight" || (event.key === "Enter" && event.target === event.currentTarget)) {
      consume();
      onNext();
    } else if (event.key === "ArrowLeft") {
      consume();
      if (!isFirst) onPrevious();
    }
  };

  const nextLabel = t(isLast ? "tour.finish" : target.state === "missing" ? "tour.skip" : "tour.next");
  const placement = target.placement ?? { vertical: "bottom", horizontal: "right" };

  return createPortal(
    <div
      ref={cardRef}
      className="tour-card"
      role="region"
      aria-label={t("tour.cardLabel", { title: tour.title })}
      tabIndex={-1}
      data-vertical={placement.vertical}
      data-horizontal={placement.horizontal}
      data-target-state={target.state}
      data-testid="tour-card"
      onKeyDown={onKeyDown}
    >
      <p className="kicker tour-card__progress" data-testid="tour-progress">
        {t("tour.progress", { index: index + 1, total })}
      </p>
      <h3 className="tour-card__title" data-testid="tour-title">
        {step.title}
      </h3>
      <p className="tour-card__text" data-testid="tour-text">
        {step.text}
      </p>
      {step.targetLabel && target.state !== "missing" && (
        <p className="hint tour-card__target" data-testid="tour-target-label">
          {t("tour.landmark", { label: step.targetLabel })}
        </p>
      )}
      {missingText && (
        <p className="tour-card__missing" data-testid="tour-missing">
          {missingText}
        </p>
      )}
      <div className="tour-card__actions">
        <button type="button" className="btn-text tour-card__quit" data-testid="tour-quit" onClick={onQuit}>
          {t("tour.quit")}
        </button>
        <button type="button" className="btn btn-secondary" disabled={isFirst} data-testid="tour-previous" onClick={onPrevious}>
          {t("tour.previous")}
        </button>
        <button type="button" className="btn btn-primary" data-testid="tour-next" onClick={onNext}>
          {nextLabel}
        </button>
      </div>
      <p className="sr-only" role="status" aria-live="polite" data-testid="tour-live">
        {announcementFor(step, index, total, missingText)}
      </p>
    </div>,
    portalNode,
  );
}
