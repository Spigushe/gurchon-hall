import { t } from "../../i18n";
import { isTranslatable, translateRefusal, type Refusal } from "../../i18n/refusal";
import type { components } from "../../api-client/schema.d.ts";
import type { SyncTransport, SyncVerdict, TransportResult } from "../core/types";
import { CREATION_BINDINGS } from "./references";
import type { ApiClient, VtesOperation } from "./types";

type SyncOperationResult = components["schemas"]["SyncOperationResult"];

/**
 * Verdict du contrat -> verdict générique du moteur.
 *
 * Une création appliquée (ou rejouée) rend sa correspondance référence client
 * -> identifiant serveur. Le genre de la ressource et le champ qui porte son
 * identifiant se lisent dans `CREATION_BINDINGS` (deck, joueur, lieu, tournoi,
 * partie) ; le genre n'est rangé que hors deck, absent valant deck.
 */
export function toVerdict(result: SyncOperationResult): SyncVerdict {
  return {
    operationId: result.operation_id,
    outcome: result.outcome,
    error: result.error ? errorOf(result.error) : null,
    refs: bindingsOf(result),
  };
}

function errorOf({ code, message, reason, params, causes }: NonNullable<SyncOperationResult["error"]>) {
  return {
    code,
    message,
    ...(reason ? { reason } : {}),
    ...(params ? { params } : {}),
    ...(causes ? { causes } : {}),
  };
}

function bindingsOf(result: SyncOperationResult): SyncVerdict["refs"] {
  if (result.error !== null || result.client_ref === null) return [];
  const creation = Object.hasOwn(CREATION_BINDINGS, result.type)
    ? CREATION_BINDINGS[result.type]
    : undefined;
  if (!creation) return [];
  const id = (result.resource as Record<string, unknown> | null)?.[creation.idField];
  if (typeof id !== "number") return [];
  return [
    {
      ref: result.client_ref,
      id,
      ...(creation.kind === "deck" ? {} : { kind: creation.kind }),
    },
  ];
}

/** One entry of a 422: its translation when it carries a known code, else « field: message ». */
function describeFieldError(item: unknown): string {
  if (!item || typeof item !== "object" || !("msg" in item)) return String(item);
  const { loc, msg, ctx } = item as { loc?: unknown[]; msg: string; ctx?: Omit<Refusal, "message"> };
  const refusal = { code: ctx?.code, params: ctx?.params, causes: ctx?.causes, message: msg };
  if (isTranslatable(refusal)) return translateRefusal(refusal);
  return loc?.length ? t("offline.fieldError", { field: loc.join("."), error: msg }) : msg;
}

/**
 * Readable text of a FastAPI error body, translated when it carries a code:
 * a standard 422 (details in `ctx`) or `{"detail", "code", "params", "causes"}`.
 */
export function describeErrorBody(body: unknown): string {
  if (body && typeof body === "object" && "detail" in body) {
    const { detail, code, params, causes } = body as { detail: unknown } & Omit<Refusal, "message">;
    if (typeof detail === "string") return translateRefusal({ code, params, causes, message: detail });
    if (Array.isArray(detail)) return detail.map(describeFieldError).join(t("offline.listSeparator"));
  }
  return "";
}

/** `Retry-After` en secondes entières (la seule forme que le contrat promet), en millisecondes. */
export function parseRetryAfter(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value.trim())) return undefined;
  return Number(value.trim()) * 1000;
}

/**
 * Transport de la file VtES : `POST /sync` par le client typé généré.
 *
 * Ne lève jamais : réseau coupé, 503 transitoire (écriture concurrente,
 * `Retry-After` respecté), autre 5xx, 4xx inattendu deviennent `unavailable` (le moteur réessaiera, rien n'est perdu) ;
 * 422 devient `invalid` (le moteur isole l'opération fautive) ; 401 (Lot 6 :
 * pas de session, expirée ou révoquée) devient `unauthenticated` (le moteur
 * met le rejeu en pause, sans bissection ni refus — `core/syncEngine.ts`) ;
 * 200 devient `ok`. Le contrat garantit qu'un lot rend toujours 200 ou 401,
 * jamais 409 ni 404 (§7, `docs/lots/06-comptes/decisions.md`).
 */
export function createVtesSyncTransport(client: ApiClient): SyncTransport<VtesOperation> {
  return {
    async send(operations, signal): Promise<TransportResult> {
      try {
        const { data, error, response } = await client.POST("/sync", {
          body: { operations },
          signal,
        });
        if (data) return { status: "ok", verdicts: data.results.map(toVerdict) };
        if (response.status === 422) {
          return {
            status: "invalid",
            message: describeErrorBody(error) || t("offline.batchRefused"),
          };
        }
        if (response.status === 401) {
          return {
            status: "unauthenticated",
            message: describeErrorBody(error) || t("offline.authRequired"),
          };
        }
        const retryAfterMs = parseRetryAfter(response.headers.get("Retry-After"));
        return {
          status: "unavailable",
          httpStatus: response.status,
          message: describeErrorBody(error) || response.statusText || t("offline.unexpectedResponse"),
          ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
        };
      } catch (error) {
        return {
          status: "unavailable",
          message: error instanceof Error ? error.message : t("offline.networkUnavailable"),
        };
      }
    },
  };
}
