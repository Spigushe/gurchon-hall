import { describe, expect, it } from "vitest";
import { generatePassword, parseAccounts, PASSWORD_MIN } from "../collector/accounts.ts";

const ADMIN = "admin martin un-mot-de-passe";

describe("fichier des comptes", () => {
  it("lit rôle, nom et mot de passe, espaces compris, en ignorant commentaires et lignes vides", () => {
    const text = `\uFEFF# comptes\r\n\r\n${ADMIN}\r\nmember Alice trois mots secrets\r\n`;
    expect(parseAccounts(text)).toEqual([
      { role: "admin", name: "martin", password: "un-mot-de-passe" },
      { role: "member", name: "alice", password: "trois mots secrets" },
    ]);
  });

  it.each([
    ["une ligne incomplète", `${ADMIN}\nmember alice`, "Ligne 2"],
    ["un rôle inconnu", "chef martin un-mot-de-passe", "rôle"],
    ["un nom refusé", `${ADMIN}\nmember al.ice un-mot-de-passe`, "nom"],
    ["un mot de passe court", "admin martin court", "12"],
    ["un doublon", `${ADMIN}\nmember MARTIN un-mot-de-passe`, "même nom"],
    ["aucun administrateur", "member alice un-mot-de-passe", "admin"],
  ])("refuse %s", (_, text, message) => {
    expect(() => parseAccounts(text)).toThrow(message);
  });

  it("ne cite jamais le mot de passe dans une erreur", () => {
    expect(() => parseAccounts("admin mar.tin secret-a-ne-pas-citer")).toThrow(/^(?!.*secret).*$/);
  });

  it("tire des mots de passe valides et différents", () => {
    const drawn = Array.from({ length: 50 }, generatePassword);
    expect(new Set(drawn).size).toBe(50);
    for (const password of drawn) expect(password).toMatch(/^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/);
    expect(drawn[0]!.length).toBeGreaterThanOrEqual(PASSWORD_MIN);
  });
});
