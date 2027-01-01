import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import createClient from "openapi-fetch";
import { describe, expect, it } from "vitest";
import type { paths } from "../../../../src/api-client/schema.d.ts";
import {
  ACCOUNT_RULES,
  describeAccountRefusal,
  DISPLAY_NAME_MAX_LENGTH,
  LOG_IN_RULES,
  SIGN_UP_RULES,
} from "../../../../src/features/auth/accountRefusal";
import { logIn, signUp } from "../../../../src/features/auth/authApi";

/** What FastAPI answers to a bound checked by Pydantic: an English sentence and no code. */
const entry = (field: string, msg: string, ctx?: object) => ({ type: "string_too_long", loc: ["body", field], msg, ...(ctx ? { ctx } : {}) });
const email = entry("email", "value is not a valid email address: An email address must have an @-sign.", { reason: "An email address must have an @-sign." });
const username = entry("username", "String should have at least 3 characters", { min_length: 3 });

const refusing = (...detail: object[]) =>
  createClient<paths>({
    baseUrl: "http://api.test",
    fetch: async () => new Response(JSON.stringify({ detail }), { status: 422, headers: { "Content-Type": "application/json" } }),
  });

describe("describeAccountRefusal", () => {
  it("states the rule of each refused field, once", () => {
    expect(describeAccountRefusal({ detail: [email, username, username] }, SIGN_UP_RULES)).toBe(
      "Cette adresse e-mail n'est pas valide. Nom d'utilisateur : De 3 à 32 caractères : lettres non accentuées, chiffres, tiret ou tiret bas.",
    );
  });

  it("prefers the code of the server to the rule of the field", () => {
    const coded = entry("current_password", "The current password is wrong.", { code: "account_username_taken", params: { username: "Zoe" } });
    expect(describeAccountRefusal({ detail: [coded] }, ACCOUNT_RULES)).toContain("Zoe");
  });

  it("keeps the sentence of a field without a rule, and of an error that is not a 422", () => {
    expect(describeAccountRefusal({ detail: [entry("role", "Extra inputs are not permitted")] }, SIGN_UP_RULES)).toBe("Extra inputs are not permitted");
    expect(describeAccountRefusal({ detail: [{ msg: "No place" }, null, "x"] }, SIGN_UP_RULES)).toBe("No place");
    expect(describeAccountRefusal({ detail: "Maintenance" }, SIGN_UP_RULES)).toBe("Maintenance");
    for (const body of [null, "text", {}, { detail: [] }]) expect(describeAccountRefusal(body, SIGN_UP_RULES)).toBe("");
  });
});

describe("sign-up and sign-in", () => {
  it("shows the rule at sign-up", async () => {
    const result = await signUp(refusing(email), { email: "zoe", username: "zoe", password: "x" });
    expect(result).toMatchObject({ kind: "error", status: 422, message: "Cette adresse e-mail n'est pas valide." });
  });

  it("says nothing of the password rule at sign-in", async () => {
    const result = await logIn(refusing(entry("password", "String should have at most 128 characters")), { identifier: "zoe", password: "x" });
    expect(result).toMatchObject({ kind: "error", status: 422, message: "Le formulaire n'est pas valide." });
  });
});

describe("the contract", () => {
  const { schemas } = (
    JSON.parse(readFileSync(resolve(__dirname, "../../../../../contracts/openapi.json"), "utf8")) as {
      components: { schemas: Record<string, { properties: Record<string, { anyOf?: Array<{ maxLength?: number }> }> }> };
    }
  ).components;
  const fieldsOf = (...names: string[]) => names.flatMap((name) => Object.keys(schemas[name]!.properties));

  it("has every field that carries a rule", () => {
    expect(fieldsOf("UserSignUp")).toEqual(expect.arrayContaining(Object.keys(SIGN_UP_RULES)));
    expect(fieldsOf("UserLogIn")).toEqual(expect.arrayContaining(Object.keys(LOG_IN_RULES)));
    expect(fieldsOf("PasswordChange", "UserUpdate").sort()).toEqual(Object.keys(ACCOUNT_RULES).sort());
  });

  it("bounds the display name as the form does", () => {
    const bounds = schemas.UserUpdate!.properties.display_name!.anyOf!.map(({ maxLength }) => maxLength);
    expect(bounds).toContain(DISPLAY_NAME_MAX_LENGTH);
  });
});
