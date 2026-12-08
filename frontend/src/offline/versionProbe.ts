/**
 * Sondage de la version du serveur, pour qu'un onglet resté ouvert voie vite
 * une nouvelle coquille (recette du Lot 14, T10).
 *
 * Le navigateur ne cherche un nouveau service worker qu'au chargement complet
 * d'une page ; le routeur à hash n'en fait aucun, et le contrôle horaire de
 * `registerServiceWorker` laissait un onglet jusqu'à une heure sur l'ancienne
 * coquille après un déploiement. Le sondage lit `GET /health` (quelques
 * octets, hors cache du service worker) et, dès que la version du serveur
 * diffère de celle de la coquille, demande au navigateur de revérifier le
 * service worker. Le front et l'API se déploient ensemble : un écart veut dire
 * qu'une autre coquille est servie (plus récente, ou plus ancienne après un
 * retour arrière).
 *
 * Rythme : toutes les 5 minutes quand les versions s'accordent, chaque minute
 * tant qu'elles diffèrent et qu'aucune mise à jour n'est encore proposée (les
 * fichiers statiques peuvent arriver un peu après l'API). Aucun appel quand
 * l'onglet est masqué ou l'appareil hors ligne ; un sondage part au retour sur
 * l'onglet et au retour du réseau, au plus une fois par 30 secondes.
 *
 * Générique : aucune dépendance au domaine VtES ni au client d'API, la lecture
 * de la version est injectée.
 */

export const PROBE_INTERVAL_MS = 5 * 60 * 1000;
export const MISMATCH_RETRY_MS = 60 * 1000;
export const MIN_PROBE_GAP_MS = 30 * 1000;

export type VersionProbeOptions = {
  /** Version de la coquille, injectée au build (`__APP_VERSION__`). */
  appVersion: string;
  /** Version de l'API, ou `null` si le serveur ne répond pas. */
  readServerVersion: () => Promise<string | null>;
  /** Demande au navigateur de revérifier le service worker. */
  checkForUpdate: () => Promise<unknown>;
  /** Vrai quand une mise à jour est déjà proposée : plus rien à chercher. */
  isUpdateOffered: () => boolean;
  now?: () => number;
};

/** Démarre le sondage ; rend la fonction qui l'arrête. */
export function startVersionProbe(options: VersionProbeOptions): () => void {
  const now = options.now ?? Date.now;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastProbeAt = Number.NEGATIVE_INFINITY;
  let stopped = false;

  const schedule = (delay: number) => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(() => void probe(), delay);
  };

  const probe = async () => {
    lastProbeAt = now();
    const mismatch = canProbe() ? await probeOnce(options) : false;
    schedule(mismatch ? MISMATCH_RETRY_MS : PROBE_INTERVAL_MS);
  };

  const probeSoon = () => {
    if (now() - lastProbeAt >= MIN_PROBE_GAP_MS) void probe();
  };
  const onVisibility = () => {
    if (document.visibilityState === "visible") probeSoon();
  };

  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("online", probeSoon);
  void probe();

  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("online", probeSoon);
  };
}

function canProbe(): boolean {
  return navigator.onLine && document.visibilityState === "visible";
}

/**
 * Un sondage : vrai si les versions diffèrent et qu'aucune mise à jour n'est
 * encore proposée (le rythme passe alors à la minute). Une erreur de la
 * revérification n'interrompt pas le sondage.
 */
export async function probeOnce(options: VersionProbeOptions): Promise<boolean> {
  if (options.isUpdateOffered()) return false;
  const serverVersion = await options.readServerVersion();
  if (serverVersion === null || serverVersion === options.appVersion) return false;
  console.info(`[pwa] version du serveur ${serverVersion}, coquille ${options.appVersion} : revérification`);
  try {
    await options.checkForUpdate();
  } catch (error) {
    console.warn("[pwa] revérification du service worker impossible", error);
  }
  return true;
}
