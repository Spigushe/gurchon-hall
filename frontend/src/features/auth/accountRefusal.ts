import { t } from "../../i18n";
import { isTranslatable, translateRefusal, type Refusal } from "../../i18n/refusal";
import { describeErrorBody } from "../../offline/vtes/transport";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "./passwordRules";

/** `DISPLAY_NAME_MAX_LENGTH` of the back end, a bound of `UserUpdate.display_name`. */
export const DISPLAY_NAME_MAX_LENGTH = 64;

/** What a field accepts, in the interface language, by its name in the contract. */
export type FieldRules = Readonly<Record<string, () => string>>;

const labelled = (field: string, error: string) => t("offline.fieldError", { field, error });
const passwordRule = () => t("auth.passwordRules", { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH });

export const SIGN_UP_RULES: FieldRules = {
  email: () => t("auth.emailInvalid"),
  username: () => labelled(t("auth.username"), t("auth.usernameRules")),
  password: () => labelled(t("auth.password"), passwordRule()),
};

/** Signing in states no rule: a password may be older than the current one (Lot 6, P1). */
export const LOG_IN_RULES: FieldRules = {
  identifier: () => t("auth.error422"),
  password: () => t("auth.error422"),
};

export const ACCOUNT_RULES: FieldRules = {
  current_password: () => t("auth.currentIncorrect"),
  new_password: () => labelled(t("auth.newPassword"), passwordRule()),
  display_name: () => t("auth.displayNameRules", { max: DISPLAY_NAME_MAX_LENGTH }),
};

interface FieldError {
  loc?: unknown;
  msg?: unknown;
  ctx?: Omit<Refusal, "message">;
}

function describeEntry({ loc, msg, ctx }: FieldError, rules: FieldRules): string {
  const message = typeof msg === "string" ? msg : "";
  const refusal = { code: ctx?.code, params: ctx?.params, causes: ctx?.causes, message };
  if (isTranslatable(refusal)) return translateRefusal(refusal);
  const field = Array.isArray(loc) ? String(loc.at(-1)) : "";
  return Object.hasOwn(rules, field) ? rules[field]!() : message;
}

/**
 * Readable text of an error body of the account routes.
 *
 * A bound checked by Pydantic (length, pattern, email address) has no code: its 422
 * only has an English sentence. The rule of the field is shown instead, whatever part
 * of it was broken. A code comes first; a field without a rule keeps the server's sentence.
 */
export function describeAccountRefusal(body: unknown, rules: FieldRules): string {
  const detail = body && typeof body === "object" && "detail" in body ? body.detail : undefined;
  if (!Array.isArray(detail)) return describeErrorBody(body);
  const entries = detail.filter((item): item is FieldError => !!item && typeof item === "object");
  return [...new Set(entries.map((entry) => describeEntry(entry, rules)))].filter(Boolean).join(" ");
}
