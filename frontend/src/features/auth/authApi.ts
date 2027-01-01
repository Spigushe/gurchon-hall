import type { components } from "../../api-client/schema.d.ts";
import type { ApiClient } from "../../offline/vtes";
import { parseRetryAfter } from "../../offline/vtes/transport";
import { t } from "../../i18n";
import { describeAccountRefusal, LOG_IN_RULES, SIGN_UP_RULES, type FieldRules } from "./accountRefusal";

export type UserRead = components["schemas"]["UserRead"];
type UserSignUp = components["schemas"]["UserSignUp"];
type UserLogIn = components["schemas"]["UserLogIn"];

export interface AuthOk {
  kind: "ok";
  user: UserRead;
}

/** Réponse d'erreur du serveur (401, 403, 409, 422, 429…). */
export interface AuthError {
  kind: "error";
  status: number;
  message: string;
  /** Présent seulement pour un 429 qui porte l'en-tête. */
  retryAfterMs?: number;
}

/** Le réseau a manqué avant même d'obtenir une réponse (routes nécessairement en ligne, § D). */
export interface AuthNetworkError {
  kind: "network";
  message: string;
}

export type AuthResult = AuthOk | AuthError | AuthNetworkError;

/**
 * Un seul message par statut, sans détail qui distinguerait une adresse
 * inconnue d'un mauvais mot de passe (P1 : « pas d'oracle sur la connexion »,
 * déjà garanti côté serveur — on ne réinvente pas de distinction ici).
 * `describeAccountRefusal` (contrat) prime quand le serveur en fournit un, sinon ce
 * repli générique s'applique.
 */
const FALLBACK_MESSAGES: Record<number, string> = {
  401: t("auth.error401"),
  403: t("auth.error403"),
  409: t("auth.error409"),
  422: t("auth.error422"),
  429: t("auth.error429"),
};

function errorFrom({ status, headers }: Response, error: unknown, rules: FieldRules): AuthError {
  const retryAfterMs = status === 429 ? parseRetryAfter(headers.get("Retry-After")) : undefined;
  return {
    kind: "error",
    status,
    message: describeAccountRefusal(error, rules) || FALLBACK_MESSAGES[status] || t("auth.unexpectedError", { status }),
    ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
  };
}

function networkError(failure: unknown): AuthNetworkError {
  return {
    kind: "network",
    message: failure instanceof Error ? failure.message : t("auth.networkUnavailable"),
  };
}

/** `POST /inscription` : compte créé, session ouverte dans la même réponse (P2). */
export async function signUp(client: ApiClient, input: UserSignUp): Promise<AuthResult> {
  try {
    const { data, error, response } = await client.POST("/inscription", { body: input });
    if (data) return { kind: "ok", user: data };
    return errorFrom(response, error, SIGN_UP_RULES);
  } catch (failure) {
    return networkError(failure);
  }
}

/** `POST /connexion`. */
export async function logIn(client: ApiClient, input: UserLogIn): Promise<AuthResult> {
  try {
    const { data, error, response } = await client.POST("/connexion", { body: input });
    if (data) return { kind: "ok", user: data };
    return errorFrom(response, error, LOG_IN_RULES);
  } catch (failure) {
    return networkError(failure);
  }
}

/**
 * `POST /deconnexion` : toujours résolue, jamais levée. Un 401 ou un échec
 * réseau disent seulement que la session côté serveur était déjà morte ou
 * injoignable — l'appelant respecte quand même l'ordre du Lot 6 (D3) : purger
 * la base locale seulement après cet appel, qu'il ait réussi ou non.
 */
export async function logOut(client: ApiClient): Promise<void> {
  try {
    await client.POST("/deconnexion");
  } catch {
    // Pas de réseau : rien de plus à faire ici.
  }
}
