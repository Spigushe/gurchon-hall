import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useConnectivity, useLiveQuery } from "../../offline/react";
import { readCatalogState, useVtesOffline } from "../../offline/vtes";
import { CatalogContext, type CatalogState } from "./catalogContext";
import { isCatalogLoading } from "./catalogLoading";
import { t } from "../../i18n";

type Download = Pick<CatalogState, "status" | "error" | "authRequired">;

/**
 * L'état du téléchargement, mis à jour par morceaux. Une lecture qui aboutit après le démontage du
 * fournisseur n'écrit plus rien (#104) : en test, `window` n'existe alors plus et React lèverait.
 */
function useDownloadState(): [Download, (patch: Partial<Download>) => void] {
  const [download, setDownload] = useState<Download>({ status: "idle", error: null, authRequired: false });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const publish = useCallback((patch: Partial<Download>) => {
    if (mounted.current) setDownload((current) => ({ ...current, ...patch }));
  }, []);
  return [download, publish];
}

/**
 * État du catalogue (miroir local des ~4 000 cartes) et son téléchargement.
 *
 * Le catalogue ne se charge que sur demande (`refresh({ catalog: true })`) : sans
 * lui, la saisie hors ligne ne peut pas proposer de carte. Au premier lancement
 * en ligne, s'il est vide, on le télécharge une fois ; en cas d'échec on ne
 * boucle pas, l'utilisateur relance par le bouton, et un retour du réseau
 * autorise un nouvel essai automatique.
 *
 * Lot Chercher (P11) : même relecture automatique, une fois, quand le catalogue
 * est là mais que ses détails manquent ou sont incomplets (base montée de la
 * version 5, catalogue lu sur un ancien serveur). Elle ne se répète pas si le
 * serveur ne rend toujours pas les détails : le bouton reste.
 */
export function CatalogProvider({ children }: { children: ReactNode }) {
  const { db, refresh } = useVtesOffline();
  const online = useConnectivity();
  const stateQuery = useCallback(() => readCatalogState(db), [db]);
  const mirror = useLiveQuery(stateQuery);
  const count = mirror?.cards;
  const detailsComplete = mirror?.complete;
  const [{ status, error, authRequired }, publish] = useDownloadState();
  const running = useRef(false);

  const update = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    publish({ status: "loading", error: null });
    try {
      // `refresh` réunit les options : le catalogue demandé pendant une lecture
      // en cours est lu par la suivante.
      const report = await refresh({ catalog: true });
      if (report.refreshed.includes("catalog")) {
        publish({ status: "idle", authRequired: false });
      } else if (report.authRequired) {
        // Lot 6 : un 401, pas une panne. Rien n'a bougé (le miroir n'a pas été
        // vidé avant d'avoir tout relu, `runtime.ts`) : ce n'est pas une
        // erreur à afficher en rouge, juste une reconnexion à proposer
        // (`CatalogPanel`).
        publish({ status: "idle", authRequired: true });
      } else {
        publish({
          status: "error",
          authRequired: false,
          error: report.errors.join(t("offline.listSeparator")) || t("catalog.downloadError"),
        });
      }
    } catch (failure) {
      publish({ status: "error", authRequired: false, error: failure instanceof Error ? failure.message : String(failure) });
    } finally {
      running.current = false;
    }
  }, [refresh, publish]);

  const attempted = useRef(false);
  useEffect(() => {
    if (!online) {
      attempted.current = false;
      return;
    }
    if (mirror && !mirror.complete && !attempted.current) {
      attempted.current = true;
      void update();
    }
  }, [online, mirror, update]);

  const loading = isCatalogLoading(mirror, status);
  const value = useMemo(
    () => ({ count, detailsComplete, loading, status, error, authRequired, update }),
    [count, detailsComplete, loading, status, error, authRequired, update],
  );
  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}
