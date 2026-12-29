import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp, type AppOptions, type UiServer } from "./harness";

/**
 * Écran Compte : ce que dit l'écran quand le serveur refuse ou ne répond pas.
 * Chaque échec garde ce qui est affiché et dit pourquoi, sans rien perdre de la
 * saisie ni de la liste.
 */

const ACCOUNT = { id: 1, email: "lea@example.org", username: "lea-v", role: "user" as const };

const session = (id: number, current: boolean) => {
  const stamp = new Date(Date.now() - 86_400_000).toISOString();
  return { id, current, user_agent: null, created_at: stamp, last_used_at: stamp, expires_at: new Date(Date.now() + 86_400_000).toISOString() };
};
const sessions = (ui: UiServer) => {
  ui.account.sessions = [session(1, true), session(2, false), session(3, false)];
};

const share = (id: number) => ({
  id,
  token: `tok${id}`.padEnd(8, "x"),
  kind: "live",
  show_notes: false,
  created_at: "2026-11-20T10:00:00Z",
  frozen_name: null,
  deck_version_number: null,
  deck: { id: 1, name: "Banu Princes", discriminator: "0001", archived_at: null, deleted_at: null },
});

async function openAccount(options: AppOptions = {}) {
  const app = await renderApp({ hash: "#/compte", account: ACCOUNT, configure: sessions, ...options });
  await screen.findByTestId("account-page");
  return app;
}

describe("sessions : échecs", () => {
  it("une fermeture refusée par le serveur garde la session et dit pourquoi", async () => {
    await openAccount({
      configure: (ui) => {
        sessions(ui);
        ui.account.failures.set("DELETE /moi/sessions/2", { status: 500, body: { detail: "Erreur interne." } });
      },
    });
    const rows = await screen.findAllByTestId("account-session");
    fireEvent.click(within(rows[1]).getByTestId("account-session-close"));
    expect(await screen.findByText("Erreur interne.")).toBeInTheDocument();
    expect(screen.getAllByTestId("account-session")).toHaveLength(3);
  });

  it("une fermeture sans réseau dit que le serveur est injoignable", async () => {
    await openAccount({
      configure: (ui) => {
        sessions(ui);
        ui.account.failures.set("DELETE /moi/sessions/2", "network");
      },
    });
    const rows = await screen.findAllByTestId("account-session");
    fireEvent.click(within(rows[1]).getByTestId("account-session-close"));
    expect(await screen.findByText("Le serveur est injoignable. Vérifiez la connexion puis réessayez.")).toBeInTheDocument();
    expect(screen.getAllByTestId("account-session")).toHaveLength(3);
  });

  it("« Fermer toutes les autres » refusé : un 401 dit de se reconnecter, la liste reste", async () => {
    await openAccount({
      configure: (ui) => {
        sessions(ui);
        ui.account.failures.set("DELETE /moi/sessions", { status: 401, body: { detail: "Session requise." } });
      },
    });
    await screen.findAllByTestId("account-session");
    fireEvent.click(screen.getByTestId("account-sessions-close-others"));
    fireEvent.click(screen.getByTestId("account-sessions-close-others-confirm"));
    expect(await screen.findByText("Votre session a expiré : reconnectez-vous pour voir vos sessions.")).toBeInTheDocument();
    expect(screen.getAllByTestId("account-session")).toHaveLength(3);
  });

  it("une lecture sans réseau dit que le serveur est injoignable", async () => {
    await openAccount({
      configure: (ui) => {
        sessions(ui);
        ui.account.failures.set("GET /moi/sessions", "network");
      },
    });
    expect(await screen.findByText("Le serveur est injoignable. Vérifiez la connexion puis réessayez.")).toBeInTheDocument();
  });
});

describe("mot de passe : session expirée", () => {
  it("un 401 dit de se reconnecter et garde la feuille ouverte avec ses saisies", async () => {
    await openAccount({
      configure: (ui) => {
        sessions(ui);
        ui.account.failures.set("POST /moi/mot-de-passe", { status: 401, body: { detail: "Session requise." } });
      },
    });
    fireEvent.click(screen.getByTestId("account-password-open"));
    await screen.findByTestId("change-password-sheet");
    fireEvent.change(screen.getByTestId("change-password-current"), { target: { value: "ancien-Mot-2passe" } });
    fireEvent.change(screen.getByTestId("change-password-new"), { target: { value: "Nuit-de-Lyon7" } });
    fireEvent.change(screen.getByTestId("change-password-confirm"), { target: { value: "Nuit-de-Lyon7" } });
    fireEvent.click(screen.getByTestId("change-password-submit"));
    expect(await screen.findByText("Votre session a expiré : reconnectez-vous, puis recommencez.")).toBeInTheDocument();
    expect(screen.getByTestId("change-password-current")).toHaveValue("ancien-Mot-2passe");
  });
});

describe("liens de partage : échecs", () => {
  const seed = (ui: UiServer) => {
    sessions(ui);
    ui.shares.list = [share(1), share(2)];
  };

  it("une lecture refusée se relance par « Réessayer »", async () => {
    const app = await openAccount({
      configure: (ui) => {
        seed(ui);
        ui.shares.failures.set("GET /moi/partages", { status: 500, body: { detail: "Erreur interne." } });
      },
    });
    expect(await screen.findByTestId("account-shares-error")).toBeInTheDocument();
    app.ui.shares.failures.clear();
    fireEvent.click(screen.getByTestId("account-shares-retry"));
    expect(await screen.findAllByTestId("account-shares-row")).toHaveLength(2);
  });

  it("cocher puis décocher une case retire le lien de la sélection", async () => {
    await openAccount({ configure: seed });
    const boxes = await screen.findAllByTestId("account-shares-select");
    fireEvent.click(boxes[0]);
    expect(screen.getByTestId("account-shares-purge-selected")).toHaveTextContent("(1)");
    fireEvent.click(boxes[0]);
    expect(screen.getByTestId("account-shares-purge-selected")).toBeDisabled();
  });

  it("une purge refusée garde la liste et dit pourquoi", async () => {
    await openAccount({
      configure: (ui) => {
        seed(ui);
        ui.shares.failures.set("DELETE /moi/partages", { status: 500, body: { detail: "Purge impossible." } });
      },
    });
    await screen.findAllByTestId("account-shares-row");
    fireEvent.click(screen.getByTestId("account-shares-purge-all"));
    fireEvent.click(screen.getByTestId("account-shares-purge-confirm"));
    expect(await screen.findByText("Purge impossible.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByTestId("account-shares-row")).toHaveLength(2));
  });
});
