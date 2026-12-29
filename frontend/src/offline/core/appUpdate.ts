/**
 * Nouvelle version de la coquille en attente (Lot 12, A6).
 *
 * Le service worker est en mode `prompt` : une version installée attend que
 * l'utilisateur la prenne. `registerServiceWorker` la signale par `offer`, avec
 * la fonction qui l'installe ; l'interface la lit par `useAppUpdate`
 * (`offline/react/`), qui la croise avec l'état de la file. Rien ici ne connaît
 * le service worker ni le domaine : le store se teste sans navigateur et se
 * reprend tel quel dans un autre projet.
 *
 * « Plus tard » (`dismiss`) ne vaut que pour cette page : le store vit en
 * mémoire, un rechargement ou un nouveau démarrage le remet à zéro, et la
 * version qui attend se représente.
 *
 * La version offerte peut venir avec les notes des releases qu'elle apporte
 * (`ReleaseNotes`, lues par `releaseNotes.ts`), que la popup affiche au-dessus
 * de « Mettre à jour ». Sans elles, la popup se contente d'annoncer la version.
 */

/** Une release publiée, telle que le déploiement l'a écrite. */
export interface ReleaseEntry {
  /** Étiquette de la release, `v2.1.0` par exemple. */
  tag: string;
  /** Titre de la release, s'il en a un. */
  name: string | null;
  /** Date de publication (ISO 8601), si connue. */
  publishedAt: string | null;
  /** Corps de la release, en Markdown. */
  body: string;
}

/** Ce que la version qui attend apporte à cette coquille. */
export interface ReleaseNotes {
  /** Étiquette de la release qui s'installe. */
  tag: string;
  /** Releases postérieures à la coquille, de la plus récente à la plus ancienne. */
  releases: ReleaseEntry[];
}

export interface AppUpdateSnapshot {
  /** Une nouvelle version est installée et attend d'être prise. */
  available: boolean;
  /** « Plus tard » : masqué jusqu'au prochain démarrage. */
  dismissed: boolean;
  /** L'installation est lancée ; la page va se recharger. */
  applying: boolean;
  /** Notes de la version qui attend, ou `null` si elles n'ont pas pu être lues. */
  notes: ReleaseNotes | null;
}

const INITIAL: AppUpdateSnapshot = { available: false, dismissed: false, applying: false, notes: null };

export class AppUpdateStore {
  private snapshot: AppUpdateSnapshot = INITIAL;
  private install: (() => Promise<void>) | null = null;
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): AppUpdateSnapshot => this.snapshot;

  /**
   * Une nouvelle version attend ; `install` l'active et recharge la page.
   * `notes` : ses notes de release, quand elles ont pu être lues.
   */
  offer(install: () => Promise<void>, notes: ReleaseNotes | null = null): void {
    this.install = install;
    this.set({ available: true, notes });
  }

  /** « Plus tard ». */
  dismiss(): void {
    this.set({ dismissed: true });
  }

  /**
   * Installe la version qui attend. Sans version offerte, ou installation déjà
   * lancée, ne fait rien. Un échec rend la popup à son état d'avant, pour
   * qu'on puisse réessayer, et remonte à l'appelant.
   */
  async apply(): Promise<void> {
    if (!this.install || this.snapshot.applying) return;
    this.set({ applying: true });
    try {
      await this.install();
    } catch (error) {
      this.set({ applying: false });
      throw error;
    }
  }

  private set(patch: Partial<AppUpdateSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }
}

/** Le store de l'application, que `registerServiceWorker` alimente. */
export const appUpdateStore = new AppUpdateStore();
