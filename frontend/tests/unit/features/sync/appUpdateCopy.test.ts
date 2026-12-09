import { describe, expect, it } from "vitest";
import {
  appUpdateHeading,
  appUpdateHints,
  appUpdateStatus,
  appUpdateSubtitle,
} from "../../../../src/features/sync/appUpdateCopy";
import type { ReleaseNotes } from "../../../../src/offline/core/appUpdate";

// Lot 12, P5 et A11 : textes de la popup « nouvelle version » (bandeau
// jusqu'au 2026-12-09, 1b-72 à 1b-76).

const waiting = (pending: number, online = true) =>
  ({ kind: "waiting", pending, online, authRequired: false, notes: null }) as const;
const ready = (rejected: number) => ({ kind: "ready", rejected, applying: false, notes: null }) as const;
const notes = (patch: Partial<ReleaseNotes> = {}): ReleaseNotes => ({
  tag: "v2.1.0",
  name: null,
  publishedAt: null,
  body: "Prêts",
  ...patch,
});

describe("appUpdateHeading", () => {
  it("la version de la release, sans le « v » de l'étiquette", () => {
    expect(appUpdateHeading(notes())).toBe("Nouvelle version 2.1.0");
  });

  it("sans notes, le titre seul", () => {
    expect(appUpdateHeading(null)).toBe("Nouvelle version");
  });
});

describe("appUpdateSubtitle", () => {
  it("le titre de la release quand il dit autre chose que l'étiquette", () => {
    expect(appUpdateSubtitle(notes({ name: "Prêts de cartes" }))).toBe("Prêts de cartes");
  });

  it("rien quand il répète l'étiquette, ou sans titre", () => {
    expect(appUpdateSubtitle(notes({ name: "v2.1.0" }))).toBeNull();
    expect(appUpdateSubtitle(notes({ name: "2.1.0" }))).toBeNull();
    expect(appUpdateSubtitle(notes())).toBeNull();
    expect(appUpdateSubtitle(null)).toBeNull();
  });
});

describe("appUpdateStatus", () => {
  it("file vide ou refus seulement : rien n'empêche la mise à jour", () => {
    expect(appUpdateStatus(ready(0))).toBeNull();
    expect(appUpdateStatus(ready(2))).toBeNull();
  });

  it("saisies en attente : elle s'installera après leur envoi, au singulier comme au pluriel", () => {
    expect(appUpdateStatus(waiting(3))).toBe("Elle s'installera une fois vos 3 saisies synchronisées.");
    expect(appUpdateStatus(waiting(1))).toBe("Elle s'installera une fois votre saisie synchronisée.");
  });
});

describe("appUpdateHints", () => {
  it("rien à ajouter quand la file est vide", () => {
    expect(appUpdateHints(ready(0))).toEqual([]);
  });

  it("des refus ne bloquent pas, et sont dits conservés", () => {
    expect(appUpdateHints(ready(2))).toEqual(["2 saisies refusées restent à régler ; elles seront conservées."]);
    expect(appUpdateHints(ready(1))).toEqual(["1 saisie refusée reste à régler ; elle sera conservée."]);
  });

  it("en attente : où suivre l'envoi (A11), et hors ligne quand il reprendra", () => {
    expect(appUpdateHints(waiting(3))).toEqual(["L'envoi se suit dans Compte › Synchronisation."]);
    expect(appUpdateHints(waiting(3, false))).toEqual([
      "Hors ligne : l'envoi reprendra au retour du réseau.",
      "L'envoi se suit dans Compte › Synchronisation.",
    ]);
  });
});
