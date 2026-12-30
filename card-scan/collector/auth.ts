/** Session par code d'accès unique : un cookie dérivé du code, sans état côté serveur. */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const COOKIE_NAME = "collector_session";
const MAX_AGE = 90 * 24 * 60 * 60;

const digest = (value: string): Buffer => createHash("sha256").update(value).digest();

/** Comparaison à temps constant, quelle que soit la longueur reçue. */
const sameSecret = (a: string, b: string): boolean => timingSafeEqual(digest(a), digest(b));

export interface Auth {
  codeMatches(code: unknown): boolean;
  hasSession(cookieHeader: string | undefined): boolean;
  sessionCookie(): string;
  clearedCookie(): string;
}

export function createAuth(accessCode: string, secure: boolean): Auth {
  // Changer le code change le jeton : toutes les sessions tombent.
  const token = createHmac("sha256", accessCode).update("card-scan-collector/session/v1").digest("hex");
  const cookie = (value: string, maxAge: number): string =>
    `${COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
  return {
    codeMatches: (code) => typeof code === "string" && sameSecret(code.trim(), accessCode),
    hasSession: (header) =>
      (header ?? "")
        .split(";")
        .map((part) => part.trim())
        .some((part) => part.startsWith(`${COOKIE_NAME}=`) && sameSecret(part.slice(COOKIE_NAME.length + 1), token)),
    sessionCookie: () => cookie(token, MAX_AGE),
    clearedCookie: () => cookie("", 0),
  };
}
