import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { navigate, parseHash, type Route } from "../../app/routes";
import { useVtesOffline, type TutorialStatus } from "../../offline/vtes";
import { TourCard } from "./TourCard";
import { TourContext } from "./TourContext";
import { TOURS } from "./tours";

interface Session {
  key: string;
  index: number;
}

/**
 * Va à l'écran d'une étape quand on n'y est pas. Une étape qui porte une intention
 * d'ouverture (la feuille d'ajout) y va toujours : la page l'applique puis la retire
 * de l'adresse, si bien que l'adresse courante ne la porte plus. Une étape qui nomme un
 * rangement (`inventory`, même `undefined` pour toute la Collection) y va si l'on est ailleurs.
 */
function enterRoute(route: Route | undefined) {
  if (!route) return;
  const current = parseHash(window.location.hash);
  const intent = "intent" in route && route.intent !== undefined;
  const elsewhere =
    route.name === "stock" && "inventory" in route && current.name === "stock" && current.inventory !== route.inventory;
  if (intent || elsewhere || current.name !== route.name) navigate(route);
}

/**
 * Le tutoriel en cours (Lot 19, D3, I5) : une clé et un numéro d'étape, **en
 * mémoire** seulement. Rien de l'étape n'est écrit en base (A2) : un rechargement
 * le ferme, et il se relance au début. Seule l'issue s'écrit, par la couche
 * locale (`recordTutorial`, miroir et file dans une transaction, sans appel
 * serveur) : « terminé » au bout du dernier pas, « quitté » à Quitter ou à Échap.
 * Relancer un tutoriel déjà terminé ou quitté ne défait rien (A4, D5).
 *
 * Le fournisseur monte la carte (`TourCard`) à côté du reste de l'application et
 * ne change aucune donnée métier : une étape peut seulement changer d'écran.
 */
export function TourProvider({ children }: { children: ReactNode }) {
  const { actions } = useVtesOffline();
  const [session, setSession] = useState<Session | null>(null);
  const tour = session ? TOURS[session.key] : undefined;

  const record = useCallback(
    (key: string, status: TutorialStatus) => {
      // Une issue qui n'a pas pu s'écrire ne doit jamais bloquer ni casser le tutoriel.
      void actions.recordTutorial(key, status).catch(() => null);
    },
    [actions],
  );

  const start = useCallback(
    (key: string) => {
      const definition = TOURS[key];
      if (!definition) return;
      if (session && session.key !== key) record(session.key, "dismissed");
      setSession({ key, index: 0 });
      enterRoute(definition.steps[0].route);
    },
    [record, session],
  );

  const goTo = (index: number) => {
    if (!session || !tour) return;
    setSession({ key: session.key, index });
    enterRoute(tour.steps[index].route);
  };

  const quit = useCallback(() => {
    if (!session) return;
    record(session.key, "dismissed");
    setSession(null);
  }, [record, session]);

  const next = () => {
    if (!session || !tour) return;
    if (session.index >= tour.steps.length - 1) {
      record(session.key, "completed");
      setSession(null);
    } else goTo(session.index + 1);
  };

  // Échap quitte aussi quand le focus n'est pas dans la carte, sauf devant une
  // feuille ouverte : Échap la ferme, et le tutoriel continue (sa cible est alors
  // absente, ce qu'il dit).
  const active = session !== null;
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      quit();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [active, quit]);

  const value = useMemo(() => ({ activeKey: session?.key ?? null, start }), [session?.key, start]);

  return (
    <TourContext.Provider value={value}>
      {children}
      {session && tour && (
        <TourCard
          tour={tour}
          index={session.index}
          onPrevious={() => goTo(Math.max(0, session.index - 1))}
          onNext={next}
          onQuit={quit}
        />
      )}
    </TourContext.Provider>
  );
}
