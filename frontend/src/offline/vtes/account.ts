import type { components } from "../../api-client/schema.d.ts";
import type { VtesOfflineDb } from "./db";
import type { VtesOperation } from "./types";

type Schemas = components["schemas"];

/**
 * Copie locale, non secrète, du dernier `GET /moi` reçu (Lot 6, § P3 de
 * `docs/lots/06-comptes/plan.md` : « qui est connecté ? »). Jamais de jeton ni
 * d'empreinte : le cookie de session est `HttpOnly`, ce client ne le lit
 * jamais et n'en a pas besoin pour savoir qui est connecté hors ligne.
 */
export type LocalAccount = Pick<Schemas["UserRead"], "id" | "email" | "username" | "role"> &
  Partial<Pick<Schemas["UserRead"], "display_name" | "card_language" | "scan_sharing">>;

/** Nom de la base IndexedDB d'un compte : un compte, une base (P3, Lot 6). */
export function dbNameForAccount(userId: number): string {
  return `gurchon-hall-offline-u${userId}`;
}

const ACCOUNT_META_KEY = "account";

/**
 * Mémorise l'identité connue dans la base **de ce compte**, pour l'afficher
 * hors ligne sans dépendre du réseau. À appeler après chaque réponse
 * `UserRead` (inscription, connexion, `GET /moi`) une fois la base du bon
 * compte ouverte.
 *
 * A setting still queued (card language, sharing of the scans) wins over the one
 * received: the answer predates it.
 */
export async function saveLocalAccount(db: VtesOfflineDb, account: LocalAccount): Promise<void> {
  await db.transaction("rw", [db.meta, db.outbox], async () => {
    await db.meta.put({ key: ACCOUNT_META_KEY, value: { ...account, ...(await pendingSettings(db)) } });
  });
}

async function pendingSettings(db: VtesOfflineDb): Promise<Partial<LocalAccount>> {
  const queued: Partial<LocalAccount> = {};
  for (const { state, operation } of await db.outbox.orderBy("rank").toArray()) {
    if (state === "rejected") continue;
    const sent = operation as VtesOperation;
    if (sent.type === "account.set_card_language") queued.card_language = sent.data.language_code;
    if (sent.type === "account.set_scan_sharing") queued.scan_sharing = sent.data.enabled;
  }
  return queued;
}

/** Card language proposed when the account never chose one. */
export const DEFAULT_CARD_LANGUAGE = "EN";

/** Card language preselected in entry forms: the account's choice, English otherwise. */
export async function readCardLanguage(db: VtesOfflineDb): Promise<string> {
  return (await readLocalAccount(db))?.card_language ?? DEFAULT_CARD_LANGUAGE;
}

/**
 * Relit l'identité mémorisée dans cette base, ou `null` si elle n'y a jamais
 * été écrite (base neuve, jamais connectée depuis cet appareil).
 */
export async function readLocalAccount(db: VtesOfflineDb): Promise<LocalAccount | null> {
  const row = await db.meta.get(ACCOUNT_META_KEY);
  return (row?.value as LocalAccount | undefined) ?? null;
}

const ACTIVE_ACCOUNT_STORAGE_KEY = "gurchon-hall:active-account-id";

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    // Navigation privée très restrictive, ou environnement sans `window` :
    // tant pis pour la reprise automatique au prochain démarrage.
    return null;
  }
}

/**
 * Pointeur, **hors de toute base IndexedDB**, vers le compte actif sur cet
 * appareil. Sert uniquement à choisir **quel** `dbName` ouvrir au prochain
 * démarrage, avant d'avoir pu lire quoi que ce soit dans une base : la copie
 * complète de `GET /moi` (`LocalAccount`) vit, elle, *dans* la base de ce
 * compte (`saveLocalAccount`) — ce pointeur-ci ne fait que désigner laquelle
 * ouvrir, le problème de l'œuf et de la poule que `dbName` pose à l'ouverture
 * de la base.
 *
 * Choix non dicté mot pour mot par `docs/lots/06-comptes/plan.md` (qui place la
 * copie de `/moi` « dans la base locale », sans trancher comment retrouver
 * cette base avant de l'avoir ouverte) : stocké en `localStorage`, lu de
 * façon synchrone, jamais envoyé au serveur. Un identifiant de compte n'est
 * pas secret (`docs/lots/06-comptes/decisions.md` : les identifiants séquentiels sont déjà
 * un oracle mineur accepté). Voir `README.md`, section « Multi-compte ».
 */
export function rememberActiveAccountId(userId: number): void {
  storage()?.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, String(userId));
}

/** Compte actif mémorisé, ou `null` (jamais connecté, ou oublié depuis). */
export function readActiveAccountId(): number | null {
  const raw = storage()?.getItem(ACTIVE_ACCOUNT_STORAGE_KEY);
  if (!raw) return null;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Oublie le compte actif (déconnexion). N'efface aucune base IndexedDB : voir `purge`. */
export function forgetActiveAccountId(): void {
  storage()?.removeItem(ACTIVE_ACCOUNT_STORAGE_KEY);
}
